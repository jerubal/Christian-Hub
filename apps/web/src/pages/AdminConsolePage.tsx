import { useAuth } from '../context/AuthContext';

export function AdminConsolePage() {
  const { role } = useAuth();
  return (
    <section className="space-y-4">
      <h2 className="text-2xl font-bold tracking-tight">Admin &amp; Moderation Console</h2>
      <p className="text-sm text-secondary">
        Signed in with elevated role: <strong className="uppercase text-accent">{role}</strong>.
        Sprint 5 will populate the YouTube whitelist/quota monitor (`FR-ADM-01`), catalog/rights
        CRUD (`FR-ADM-02..03`), report queue (`FR-ADM-04`), and immutable audit log viewer
        (`FR-ADM-05`).
      </p>
    </section>
  );
}
