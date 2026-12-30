import { createHash, createHmac } from 'node:crypto';

export const MAX_SIGNED_PDF_TTL_SEC = 900; // 15 minutes (FR-LIB-03)

export interface R2SignerConfig {
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

function sha256Hex(data: string): string {
  return createHash('sha256').update(data, 'utf8').digest('hex');
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function formatAmzDates(now: Date): { amzDate: string; dateStamp: string } {
  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
}

/**
 * Generates an AWS Signature V4 presigned GET URL for Cloudflare R2 without
 * pulling in the full AWS SDK. Strictly scoped to `private/` keys and <= 900s TTL.
 */
export function presignR2GetUrl(
  config: R2SignerConfig,
  objectKey: string,
  expiresInSec = MAX_SIGNED_PDF_TTL_SEC,
  now = new Date()
): { url: string; expires_at: string; ttl_sec: number } {
  const normalizedKey = objectKey.replace(/^\/+/, '');
  if (
    !normalizedKey.startsWith('private/') ||
    normalizedKey.includes('..') ||
    normalizedKey.includes('\\')
  ) {
    throw new Error(`Refusing to presign unsafe or non-private object key: ${objectKey}`);
  }
  if (!Number.isInteger(expiresInSec) || expiresInSec < 1 || expiresInSec > MAX_SIGNED_PDF_TTL_SEC) {
    throw new Error(`Signed URL TTL must be an integer between 1 and ${MAX_SIGNED_PDF_TTL_SEC} seconds`);
  }

  const host = `${config.accountId}.r2.cloudflarestorage.com`;
  const region = 'auto';
  const service = 's3';
  const { amzDate, dateStamp } = formatAmzDates(now);
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const encodedPath = `/${encodeRfc3986(config.bucket)}/${normalizedKey
    .split('/')
    .map(encodeRfc3986)
    .join('/')}`;

  const queryParams: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${config.accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expiresInSec)],
    ['X-Amz-SignedHeaders', 'host'],
  ];

  queryParams.sort(([a], [b]) => a.localeCompare(b));
  const canonicalQuery = queryParams
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');

  const canonicalRequest = [
    'GET',
    encodedPath,
    canonicalQuery,
    `host:${host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmac(`AWS4${config.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  const expiresAt = new Date(now.getTime() + expiresInSec * 1000).toISOString();
  return {
    url: `https://${host}${encodedPath}?${canonicalQuery}&X-Amz-Signature=${signature}`,
    expires_at: expiresAt,
    ttl_sec: expiresInSec,
  };
}

const ALLOWED_QUARANTINE_MIMES = new Set([
  'application/pdf',
  'audio/mpeg',
  'audio/mp4',
  'audio/aac',
  'audio/x-m4a',
  'audio/ogg',
]);

/**
 * Generates an AWS SigV4 presigned PUT URL strictly confined to `quarantine/`
 * so admin uploads always undergo validation & malware scanning prior to publish (FR-ADM-03).
 */
export function presignR2PutUrl(
  config: R2SignerConfig,
  objectKey: string,
  contentType: string,
  expiresInSec = 600,
  now = new Date()
): { url: string; object_key: string; expires_at: string; ttl_sec: number } {
  const normalizedKey = objectKey.replace(/^\/+/, '');
  if (
    !normalizedKey.startsWith('quarantine/') ||
    normalizedKey.includes('..') ||
    normalizedKey.includes('\\')
  ) {
    throw new Error(`Refusing to presign PUT outside quarantine/ prefix: ${objectKey}`);
  }
  const mime = contentType.trim().toLowerCase();
  if (!ALLOWED_QUARANTINE_MIMES.has(mime)) {
    throw new Error(`Unsupported upload MIME type: ${contentType}`);
  }
  if (!Number.isInteger(expiresInSec) || expiresInSec < 1 || expiresInSec > 600) {
    throw new Error('Quarantine upload TTL must be an integer between 1 and 600 seconds');
  }

  const host = `${config.accountId}.r2.cloudflarestorage.com`;
  const region = 'auto';
  const service = 's3';
  const { amzDate, dateStamp } = formatAmzDates(now);
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const encodedPath = `/${encodeRfc3986(config.bucket)}/${normalizedKey
    .split('/')
    .map(encodeRfc3986)
    .join('/')}`;

  const queryParams: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${config.accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expiresInSec)],
    ['X-Amz-SignedHeaders', 'content-type;host'],
  ];

  queryParams.sort(([a], [b]) => a.localeCompare(b));
  const canonicalQuery = queryParams
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');

  const canonicalRequest = [
    'PUT',
    encodedPath,
    canonicalQuery,
    `content-type:${mime}\nhost:${host}\n`,
    'content-type;host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmac(`AWS4${config.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  return {
    url: `https://${host}${encodedPath}?${canonicalQuery}&X-Amz-Signature=${signature}`,
    object_key: normalizedKey,
    expires_at: new Date(now.getTime() + expiresInSec * 1000).toISOString(),
    ttl_sec: expiresInSec,
  };
}
