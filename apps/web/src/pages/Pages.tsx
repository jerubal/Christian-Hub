import { Link } from 'react-router-dom';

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
