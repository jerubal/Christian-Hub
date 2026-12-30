import { isValidPinCode } from '@christian-hub/shared';
import { supabase } from './supabase';

// ----------------------------------------------------------------------------
// Helpers (browser-native Web Crypto API — zero external crypto deps)
// ----------------------------------------------------------------------------
function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// ----------------------------------------------------------------------------
// 1. Local Device App-Lock (FR-AUTH-05) — UI GATE ONLY, NOT CLOUD E2EE
// ----------------------------------------------------------------------------
const LOCAL_LOCK_KEY = 'chub-notebook-local-lock';

interface LocalLockConfig {
  salt_b64: string;
  pin_hash_hex: string;
  created_at: string;
}

export function hasLocalPinLock(): boolean {
  try {
    return Boolean(localStorage.getItem(LOCAL_LOCK_KEY));
  } catch {
    return false;
  }
}

export async function setLocalPinLock(pin: string): Promise<{ error: string | null }> {
  if (!isValidPinCode(pin)) {
    return { error: 'PIN must be 4 to 6 digits.' };
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const saltB64 = bytesToBase64(salt);
  const hash = await sha256Hex(`${saltB64}:${pin.trim()}`);
  const cfg: LocalLockConfig = {
    salt_b64: saltB64,
    pin_hash_hex: hash,
    created_at: new Date().toISOString(),
  };
  localStorage.setItem(LOCAL_LOCK_KEY, JSON.stringify(cfg));
  return { error: null };
}

export async function verifyLocalPinLock(pin: string): Promise<boolean> {
  try {
    const raw = localStorage.getItem(LOCAL_LOCK_KEY);
    if (!raw) return true;
    const cfg = JSON.parse(raw) as LocalLockConfig;
    const hash = await sha256Hex(`${cfg.salt_b64}:${pin.trim()}`);
    return hash === cfg.pin_hash_hex;
  } catch {
    return false;
  }
}

export function removeLocalPinLock(): void {
  try {
    localStorage.removeItem(LOCAL_LOCK_KEY);
  } catch {
    // Ignore storage errors
  }
}

export async function isPlatformBiometricAvailable(): Promise<boolean> {
  try {
    if (!window.PublicKeyCredential) return false;
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

const WEBAUTHN_CRED_KEY = 'chub-webauthn-cred-id';

export function hasBiometricPasskey(): boolean {
  try {
    return Boolean(localStorage.getItem(WEBAUTHN_CRED_KEY));
  } catch {
    return false;
  }
}

export async function registerBiometricPasskey(userLabel = 'Member'): Promise<{ error: string | null }> {
  try {
    if (!window.PublicKeyCredential || !navigator.credentials?.create) {
      return { error: 'Biometric passkeys are not supported in this browser.' };
    }
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const userId = crypto.getRandomValues(new Uint8Array(16));
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { name: 'Christian Society Hub' },
        user: { id: userId, name: userLabel, displayName: userLabel },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },   // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
        },
        timeout: 60_000,
      },
    })) as PublicKeyCredential | null;

    if (!cred) return { error: 'Biometric setup was cancelled.' };
    localStorage.setItem(WEBAUTHN_CRED_KEY, bytesToBase64(new Uint8Array(cred.rawId)));
    return { error: null };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Unable to enable biometric lock.' };
  }
}

export async function verifyBiometricPasskey(): Promise<boolean> {
  try {
    const rawIdB64 = localStorage.getItem(WEBAUTHN_CRED_KEY);
    if (!rawIdB64 || !navigator.credentials?.get) return false;
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [{ type: 'public-key', id: base64ToBytes(rawIdB64) }],
        userVerification: 'required',
        timeout: 60_000,
      },
    });
    return Boolean(assertion);
  } catch {
    return false;
  }
}

export async function encryptBinaryBlob(dek: CryptoKey, data: ArrayBuffer): Promise<{ iv: Uint8Array<ArrayBuffer>; ciphertext: ArrayBuffer }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, dek, data);
  return { iv, ciphertext };
}

export async function decryptBinaryBlob(dek: CryptoKey, iv: Uint8Array<ArrayBuffer>, ciphertext: ArrayBuffer): Promise<ArrayBuffer> {
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv }, dek, ciphertext);
}

// ----------------------------------------------------------------------------
// 2. True Client-Side Passphrase E2EE Vault (FR-NOT-06, ADR-0005)
// Uses Web Crypto PBKDF2-SHA256 (310,000 iterations, OWASP baseline) to wrap a
// random 256-bit AES-GCM Data Encryption Key (DEK).
// ----------------------------------------------------------------------------
const E2EE_VAULT_KEY = 'chub-e2ee-vault-meta';
const PBKDF2_ITERATIONS = 310_000;

export interface E2eeVaultMeta {
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt_b64: string;
  wrapped_dek_b64: string;
  wrap_iv_b64: string;
  recovery_salt_b64: string;
  recovery_wrapped_dek_b64: string;
  recovery_wrap_iv_b64: string;
}

export interface EncryptedNoteBlob {
  ciphertext_b64: string;
  iv_b64: string;
}

async function deriveKek(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations = PBKDF2_ITERATIONS): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey']
  );
}

export function getE2eeVaultMeta(): E2eeVaultMeta | null {
  try {
    const raw = localStorage.getItem(E2EE_VAULT_KEY);
    return raw ? (JSON.parse(raw) as E2eeVaultMeta) : null;
  } catch {
    return null;
  }
}

export async function syncE2eeVaultToCloud(meta: E2eeVaultMeta, userId?: string | null): Promise<{ error: string | null }> {
  if (!supabase || !userId) return { error: null };
  const { error } = await supabase.from('user_e2ee_vaults').upsert(
    {
      user_id: userId,
      kdf: meta.kdf,
      iterations: meta.iterations,
      salt_b64: meta.salt_b64,
      wrapped_dek_b64: meta.wrapped_dek_b64,
      wrap_iv_b64: meta.wrap_iv_b64,
      recovery_salt_b64: meta.recovery_salt_b64,
      recovery_wrapped_dek_b64: meta.recovery_wrapped_dek_b64,
      recovery_wrap_iv_b64: meta.recovery_wrap_iv_b64,
    },
    { onConflict: 'user_id' }
  );
  return { error: error ? error.message : null };
}

export async function loadE2eeVaultFromCloud(userId?: string | null): Promise<E2eeVaultMeta | null> {
  if (!supabase || !userId) return getE2eeVaultMeta();
  const { data, error } = await supabase
    .from('user_e2ee_vaults')
    .select('kdf, iterations, salt_b64, wrapped_dek_b64, wrap_iv_b64, recovery_salt_b64, recovery_wrapped_dek_b64, recovery_wrap_iv_b64')
    .eq('user_id', userId)
    .maybeSingle();
  if (error || !data) return getE2eeVaultMeta();
  const meta = data as E2eeVaultMeta;
  try {
    localStorage.setItem(E2EE_VAULT_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors
  }
  return meta;
}

export function formatRecoveryKey(rawBytes: Uint8Array): string {
  const hex = Array.from(rawBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return hex.match(/.{1,4}/g)?.join('-') ?? hex;
}

export async function initializeE2eeVault(passphrase: string): Promise<{
  dek: CryptoKey;
  recoveryKey: string;
  meta: E2eeVaultMeta;
}> {
  if (passphrase.length < 10) {
    throw new Error('E2EE passphrase must be at least 10 characters long.');
  }

  const dek = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt',
  ]);

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const wrapIv = crypto.getRandomValues(new Uint8Array(12));
  const kek = await deriveKek(passphrase, salt);
  const wrappedDek = new Uint8Array(await crypto.subtle.wrapKey('raw', dek, kek, { name: 'AES-GCM', iv: wrapIv }));

  const recoveryBytes = crypto.getRandomValues(new Uint8Array(16));
  const recoveryKey = formatRecoveryKey(recoveryBytes);
  const recSalt = crypto.getRandomValues(new Uint8Array(16));
  const recIv = crypto.getRandomValues(new Uint8Array(12));
  const recKek = await deriveKek(recoveryKey, recSalt);
  const recWrappedDek = new Uint8Array(await crypto.subtle.wrapKey('raw', dek, recKek, { name: 'AES-GCM', iv: recIv }));

  const meta: E2eeVaultMeta = {
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt_b64: bytesToBase64(salt),
    wrapped_dek_b64: bytesToBase64(wrappedDek),
    wrap_iv_b64: bytesToBase64(wrapIv),
    recovery_salt_b64: bytesToBase64(recSalt),
    recovery_wrapped_dek_b64: bytesToBase64(recWrappedDek),
    recovery_wrap_iv_b64: bytesToBase64(recIv),
  };

  localStorage.setItem(E2EE_VAULT_KEY, JSON.stringify(meta));
  return { dek, recoveryKey, meta };
}

export async function unlockE2eeVault(
  passphraseOrRecoveryKey: string,
  meta: E2eeVaultMeta,
  useRecovery = false
): Promise<CryptoKey> {
  const salt = base64ToBytes(useRecovery ? meta.recovery_salt_b64 : meta.salt_b64);
  const iv = base64ToBytes(useRecovery ? meta.recovery_wrap_iv_b64 : meta.wrap_iv_b64);
  const wrapped = base64ToBytes(useRecovery ? meta.recovery_wrapped_dek_b64 : meta.wrapped_dek_b64);
  const kek = await deriveKek(passphraseOrRecoveryKey.trim(), salt, meta.iterations);

  return crypto.subtle.unwrapKey(
    'raw',
    wrapped,
    kek,
    { name: 'AES-GCM', iv },
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
}

export async function encryptNotePlaintext(dek: CryptoKey, plaintext: string): Promise<EncryptedNoteBlob> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, dek, encoded)
  );
  return {
    ciphertext_b64: bytesToBase64(cipher),
    iv_b64: bytesToBase64(iv),
  };
}

export async function decryptNoteBlob(dek: CryptoKey, blob: EncryptedNoteBlob): Promise<string> {
  const iv = base64ToBytes(blob.iv_b64);
  const cipher = base64ToBytes(blob.ciphertext_b64);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, dek, cipher);
  return new TextDecoder().decode(plain);
}
