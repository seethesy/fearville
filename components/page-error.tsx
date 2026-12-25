'use client';
import { RotateCcw } from 'lucide-react';
import AppLink from '@/components/app-link';

export const PAGE_ERROR_TITLE = 'Something went wrong.';

/**
 * What a crashed page shows (app/error.tsx, app/global-error.tsx): one plain
 * message and two ways on. It never shows anything of the error. The seat
 * cookie outlives the page, so reloading a table returns its player to it.
 */
export function PageErrorPanel() {
  return (
    <section className="panel">
      <p role="alert">This page stopped working. Reload it to carry on.</p>
      <div className="actions">
        <button
          type="button"
          className="primary"
          onClick={() => window.location.reload()}
        >
          <RotateCcw size={16} aria-hidden="true" />
          Reload
        </button>
        <AppLink className="secondary" href="/">
          Back to Play
        </AppLink>
      </div>
    </section>
  );
}
