import type { Metadata } from 'next';
import { ArrowRight } from 'lucide-react';
import AppLink from '@/components/app-link';
import { HubShell } from '@/components/hub/shell';

export const metadata: Metadata = { title: 'Page not found · Fearville' };

// Rendered by vinext for any unmatched URL, with HTTP status 404.
export default function NotFound() {
  return (
    <HubShell
      active=""
      title="Page not found."
      subtitle="This path leads nowhere in Fearville. The link may be mistyped or out of date."
    >
      <section className="panel">
        <p>Head back to Play to join or start a game.</p>
        <AppLink className="primary" href="/">
          Back to Play
          <ArrowRight size={16} aria-hidden="true" />
        </AppLink>
      </section>
    </HubShell>
  );
}
