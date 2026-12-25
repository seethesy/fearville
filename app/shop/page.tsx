'use client';
import { HubShell } from '@/components/hub/shell';
import { TrustBalance } from '@/components/trust-balance';
import { useText } from '@/components/ui-text';
export default function Shop() {
  const text = useText();
  return (
    <HubShell active="Profile" place="far-hills" title={text('shop.title')}>
      <TrustBalance />
      <section className="panel section-gap">
        <p>{text('shop.soon')}</p>
      </section>
    </HubShell>
  );
}
