import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

/**
 * Titled horizontal book shelf (phone) expanding to a clean grid on desktop (SRS §14.1, §15.2).
 */
export function Shelf({
  title,
  description,
  seeAllTo,
  children,
}: {
  title: string;
  description?: string;
  seeAllTo?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-serif text-lg font-bold tracking-tight text-primary sm:text-xl">
            {title}
          </h3>
          {description && <p className="mt-0.5 text-xs text-secondary">{description}</p>}
        </div>
        {seeAllTo && (
          <Link
            to={seeAllTo}
            className="shrink-0 whitespace-nowrap py-1 text-xs font-semibold text-accent hover:underline"
          >
            See all
          </Link>
        )}
      </div>

      <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-3 md:gap-4 md:overflow-visible md:px-0 lg:grid-cols-4 xl:grid-cols-5">
        {children}
      </div>
    </section>
  );
}
