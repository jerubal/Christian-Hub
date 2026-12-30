import { Link } from 'react-router-dom';

export function LibraryPage() {
  return (
    <section className="space-y-3">
      <h2 className="text-2xl font-bold tracking-tight">PDF Bookstore &amp; Library</h2>
      <p className="text-sm text-secondary">
        Free Classics stream via Cloudflare R2 byte-range requests in Phase 1; Paid Bookstore
        signed URLs and Chapa/Stripe dual-rail checkout arrive in Phase 3 (`OD-03`).
      </p>
    </section>
  );
}

export function CommunityPage() {
  return (
    <section className="space-y-3">
      <h2 className="text-2xl font-bold tracking-tight">Community Fellowship</h2>
      <p className="text-sm text-secondary">
        Public rooms (`#prayer-requests`, `#bible-study`, `#testimonies`, `#worship-shares`) run on
        Supabase Realtime Broadcast channels with database-enforced anonymous identity masking
        (`chat_messages_public`).
      </p>
    </section>
  );
}

export function NotFoundPage() {
  return (
    <section className="space-y-3">
      <h2 className="text-2xl font-bold">Page not found</h2>
      <Link to="/" className="text-sm font-medium text-accent underline">
        Return to Today
      </Link>
    </section>
  );
}
