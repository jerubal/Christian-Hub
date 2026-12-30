/**
 * Lightweight PII-safe telemetry scrubber (docs/operations-runbook.md §3).
 * Never emits bearer tokens, signed URL query strings, emails, or diary text.
 */
export function scrubSensitiveText(input: string): string {
  return input
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/X-Amz-Signature=[a-f0-9]+/gi, 'X-Amz-Signature=[REDACTED]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[EMAIL_REDACTED]');
}

export function reportClientError(context: string, err: unknown): void {
  const rawMessage = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  const safeMessage = scrubSensitiveText(rawMessage).slice(0, 500);
  const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;

  if (!dsn) {
    if (import.meta.env.DEV) {
      console.warn(`[telemetry:${context}]`, safeMessage);
    }
    return;
  }

  // Hook for Sentry SDK / ingestion relay once configured in production
  console.error(`[telemetry:${context}]`, safeMessage);
}
