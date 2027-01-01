'use client';
import { useEffect, useSyncExternalStore } from 'react';
import { HubShell } from '@/components/hub/shell';
import { TrustBalance } from '@/components/trust-balance';
import { isNativeShell } from '@/lib/native/bridge';
import { labelText } from '@/lib/ui-text/registry';
// The app's bridge is there from the first effects on and never changes, so
// there is nothing to follow.
const unchanging = () => () => {};
export default function Shop() {
  // The iPhone app has no shop until it sells something: an address that leads
  // here opens Play instead.
  const hidden = useSyncExternalStore(unchanging, isNativeShell, () => false);
  useEffect(() => {
    if (hidden) window.location.replace('/');
  }, [hidden]);
  if (hidden) return null;
  return (
    <HubShell
      active="Profile"
      place="far-hills"
      title={labelText('shop.title')}
    >
      <div className="shop-balance">
        <TrustBalance />
      </div>
      <section className="panel section-gap">
        <p>{labelText('shop.soon')}</p>
      </section>
    </HubShell>
  );
}
