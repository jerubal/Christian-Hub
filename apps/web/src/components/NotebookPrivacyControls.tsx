import { useEffect, useState, type FormEvent } from 'react';
import { KeyRound, Lock, ShieldCheck, Unlock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  getE2eeVaultMeta,
  hasBiometricPasskey,
  hasLocalPinLock,
  initializeE2eeVault,
  isPlatformBiometricAvailable,
  loadE2eeVaultFromCloud,
  registerBiometricPasskey,
  removeLocalPinLock,
  setLocalPinLock,
  syncE2eeVaultToCloud,
  unlockE2eeVault,
  verifyBiometricPasskey,
  verifyLocalPinLock,
} from '../lib/privacy-crypto';

interface LockGateProps {
  onUnlock: () => void;
}

export function NotebookPinGate({ onUnlock }: LockGateProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [biometricAvailable, setBiometricAvailable] = useState(false);

  useEffect(() => {
    void isPlatformBiometricAvailable().then(setBiometricAvailable);
  }, []);

  const handleVerify = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const ok = await verifyLocalPinLock(pin);
    if (!ok) {
      setError('Incorrect PIN. Try again.');
      setPin('');
      return;
    }
    onUnlock();
  };

  return (
    <section className="mx-auto max-w-sm space-y-4 rounded-xl border border-border bg-surface p-6 text-center">
      <Lock className="mx-auto h-8 w-8 text-accent" />
      <h2 className="text-xl font-bold">Notebook Locked</h2>
      <p className="text-xs text-secondary">
        Enter your local device PIN (`FR-AUTH-05` UI gate) to open your private notes.
      </p>
      <form onSubmit={handleVerify} className="space-y-3">
        <input
          type="password"
          inputMode="numeric"
          maxLength={6}
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          placeholder="4–6 digit PIN"
          className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-center text-lg tracking-widest"
        />
        {error && <p className="text-xs text-danger">{error}</p>}
        <button type="submit" className="w-full rounded-lg bg-accent py-2 text-sm font-semibold text-white">
          Unlock Notebook
        </button>
      </form>
      {biometricAvailable && hasBiometricPasskey() && (
        <button
          type="button"
          onClick={async () => {
            const ok = await verifyBiometricPasskey();
            if (ok) onUnlock();
            else setError('Biometric verification failed or was cancelled.');
          }}
          className="w-full rounded-lg border border-accent px-4 py-2 text-xs font-semibold text-accent"
        >
          Unlock with Biometrics / Passkey
        </button>
      )}
    </section>
  );
}

interface PrivacyPanelProps {
  e2eeKey: CryptoKey | null;
  onE2eeKeyChange: (key: CryptoKey | null) => void;
  onLockNow: () => void;
}

export function NotebookPrivacyPanel({ e2eeKey, onE2eeKeyChange, onLockNow }: PrivacyPanelProps) {
  const { authUser } = useAuth();
  const [pinEnabled, setPinEnabled] = useState(hasLocalPinLock());
  const [newPin, setNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState<string | null>(null);
  const [bioReady, setBioReady] = useState(false);

  useEffect(() => {
    void isPlatformBiometricAvailable().then(setBioReady);
  }, []);

  const [vaultMeta, setVaultMeta] = useState(() => getE2eeVaultMeta());

  // Sync cross-device wrapped DEK metadata from user_e2ee_vaults (FR-NOT-06)
  useEffect(() => {
    if (!authUser?.id) return;
    void loadE2eeVaultFromCloud(authUser.id).then((remote) => {
      if (remote) setVaultMeta(remote);
    });
  }, [authUser?.id]);
  const [passphrase, setPassphrase] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [consentChecked, setConsentChecked] = useState(false);
  const [recoveryKeyShown, setRecoveryKeyShown] = useState<string | null>(null);
  const [vaultMsg, setVaultMsg] = useState<string | null>(null);
  const [vaultErr, setVaultErr] = useState<string | null>(null);

  const handleSavePin = async () => {
    setPinMsg(null);
    const res = await setLocalPinLock(newPin);
    if (res.error) {
      setPinMsg(res.error);
      return;
    }
    setPinEnabled(true);
    setNewPin('');
    setPinMsg('Device PIN lock enabled (salted SHA-256 hash stored locally).');
  };

  const handleInitVault = async () => {
    setVaultErr(null);
    setVaultMsg(null);
    if (!consentChecked) {
      setVaultErr('Please acknowledge that lost passphrases/recovery keys cannot be recovered.');
      return;
    }
    try {
      const res = await initializeE2eeVault(passphrase);
      setVaultMeta(res.meta);
      await syncE2eeVaultToCloud(res.meta, authUser?.id);
      onE2eeKeyChange(res.dek);
      setRecoveryKeyShown(res.recoveryKey);
      setPassphrase('');
      setVaultMsg(
        authUser?.id
          ? 'E2EE vault created, synced to cloud vault metadata, and unlocked in memory. Save your recovery key below!'
          : 'E2EE vault created & unlocked in memory. Save your recovery key below!'
      );
    } catch (err) {
      setVaultErr(err instanceof Error ? err.message : 'Unable to create E2EE vault.');
    }
  };

  const handleUnlockVault = async () => {
    if (!vaultMeta) return;
    setVaultErr(null);
    setVaultMsg(null);
    try {
      const dek = await unlockE2eeVault(passphrase, vaultMeta, useRecovery);
      onE2eeKeyChange(dek);
      setPassphrase('');
      setVaultMsg('E2EE vault unlocked in memory for this session.');
    } catch {
      setVaultErr('Invalid passphrase or recovery key.');
    }
  };

  return (
    <section className="grid gap-4 rounded-xl border border-border bg-surface p-4 md:grid-cols-2">
      {/* 1. Local Device App-Lock (FR-AUTH-05) */}
      <div className="space-y-2.5 rounded-lg border border-border bg-canvas p-3">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold">
          <Lock className="h-4 w-4 text-accent" /> Quick Device Lock (PIN)
        </h3>
        <p className="text-[11px] text-secondary">
          Device-only UI gate against shoulder-surfing. Notes remain searchable on the server via
          Postgres FTS (`ADR-0005`).
        </p>

        {pinEnabled ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onLockNow}
              className="rounded bg-accent px-3 py-1.5 text-xs font-semibold text-white"
            >
              Lock Now
            </button>
            <button
              type="button"
              onClick={() => {
                removeLocalPinLock();
                setPinEnabled(false);
                setPinMsg('Device PIN lock removed.');
              }}
              className="rounded border border-danger/40 px-3 py-1.5 text-xs font-medium text-danger"
            >
              Remove PIN
            </button>
            {bioReady && (
              <button
                type="button"
                onClick={async () => {
                  const res = await registerBiometricPasskey();
                  setPinMsg(res.error ?? 'Platform biometric passkey registered.');
                }}
                className="rounded border border-accent px-3 py-1.5 text-xs font-medium text-accent"
              >
                Enable Biometrics
              </button>
            )}
          </div>
        ) : (
          <div className="flex gap-2">
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              placeholder="4–6 digits"
              className="flex-1 rounded border border-border bg-surface px-2.5 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={() => void handleSavePin()}
              className="rounded bg-accent px-3 py-1.5 text-xs font-semibold text-white"
            >
              Enable
            </button>
          </div>
        )}
        {pinMsg && <p className="text-[11px] text-accent">{pinMsg}</p>}
      </div>

      {/* 2. True Client-Side Passphrase E2EE (FR-NOT-06) */}
      <div className="space-y-2.5 rounded-lg border border-border bg-canvas p-3">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold">
          <ShieldCheck className="h-4 w-4 text-answered" /> Passphrase E2EE Vault
        </h3>
        <p className="text-[11px] text-secondary">
          Client-side <strong>AES-256-GCM</strong> (PBKDF2-SHA256 310k rounds) — server stores only
          ciphertext (`content_text = NULL`, excluded from server FTS).
        </p>

        {e2eeKey ? (
          <div className="space-y-2">
            <p className="flex items-center gap-1 text-xs font-medium text-answered">
              <Unlock className="h-3.5 w-3.5" /> Vault unlocked in memory
            </p>
            <button
              type="button"
              onClick={() => onE2eeKeyChange(null)}
              className="rounded border border-border bg-surface px-3 py-1.5 text-xs font-medium"
            >
              Lock Vault
            </button>
          </div>
        ) : vaultMeta ? (
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-[11px] text-secondary">
              <input
                type="checkbox"
                checked={useRecovery}
                onChange={(e) => setUseRecovery(e.target.checked)}
              />
              Unlock with Recovery Key instead
            </label>
            <div className="flex gap-2">
              <input
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder={useRecovery ? 'XXXX-XXXX-…' : 'Enter E2EE passphrase'}
                className="flex-1 rounded border border-border bg-surface px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => void handleUnlockVault()}
                className="rounded bg-answered px-3 py-1.5 text-xs font-semibold text-white"
              >
                Unlock
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <input
              type="password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder="Strong passphrase (min 10 chars)"
              className="w-full rounded border border-border bg-surface px-2.5 py-1.5 text-xs"
            />
            <label className="flex items-start gap-1.5 text-[11px] text-secondary">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5"
              />
              <span>I understand lost passphrases and recovery keys mean permanent data loss.</span>
            </label>
            <button
              type="button"
              onClick={() => void handleInitVault()}
              className="inline-flex items-center gap-1 rounded bg-answered px-3 py-1.5 text-xs font-semibold text-white"
            >
              <KeyRound className="h-3.5 w-3.5" /> Create E2EE Vault
            </button>
          </div>
        )}

        {recoveryKeyShown && (
          <div className="rounded border border-warning/50 bg-warning/10 p-2 text-[11px]">
            <p className="font-semibold text-warning">Save your Recovery Key safely (shown once):</p>
            <code className="mt-1 block break-all font-mono font-bold">{recoveryKeyShown}</code>
          </div>
        )}
        {vaultMsg && <p className="text-[11px] text-answered">{vaultMsg}</p>}
        {vaultErr && <p className="text-[11px] text-danger">{vaultErr}</p>}
      </div>
    </section>
  );
}
