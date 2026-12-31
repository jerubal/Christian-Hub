import type { ReactNode } from 'react';

/**
 * Scopes the Library SRS §13.2 "Reading Room" visual system cleanly to /library/* routes
 * so surfaces turn warm paper (#FAF7F0) in Light mode and warm charcoal (#151412) in Dark mode,
 * with a single oxblood / dusty-rose accent color letting book covers carry the visual color.
 */
export function ReadingRoomShell({ children }: { children: ReactNode }) {
  return (
    <div className="reading-room -mx-4 min-h-[calc(100vh-8rem)] px-4 py-5 sm:-mx-6 sm:px-6 lg:mx-0 lg:rounded-3xl lg:border lg:border-border/60 lg:px-8 lg:py-7">
      {children}
    </div>
  );
}
