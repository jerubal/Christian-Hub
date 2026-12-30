import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { hasAnyRole, type UserRole } from '@christian-hub/shared';
import { useAuth } from '../context/AuthContext';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { loading, isAuthenticated, needsOnboarding } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div role="status" className="py-12 text-center text-sm text-secondary">
        Checking session…
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/auth" state={{ from: location.pathname }} replace />;
  }

  if (needsOnboarding && location.pathname !== '/onboarding') {
    return <Navigate to="/onboarding" replace />;
  }

  return <>{children}</>;
}

export function RequireRole({
  allowed,
  children,
}: {
  allowed: readonly UserRole[];
  children: ReactNode;
}) {
  const { loading, isAuthenticated, role } = useAuth();

  if (loading) {
    return (
      <div role="status" className="py-12 text-center text-sm text-secondary">
        Checking permissions…
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/auth" replace />;
  }

  if (!hasAnyRole(role, allowed)) {
    return (
      <section className="rounded-xl border border-border bg-surface p-6 space-y-3">
        <h2 className="text-xl font-bold">Access Restricted</h2>
        <p className="text-sm text-secondary">
          Your current role (<strong>{role}</strong>) does not have permission to view this page.
        </p>
        <Link to="/" className="inline-block text-sm font-medium text-accent underline">
          Return to Today
        </Link>
      </section>
    );
  }

  return <>{children}</>;
}
