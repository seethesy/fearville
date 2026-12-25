'use client';
import { HubShell } from '@/components/hub/shell';
import { PAGE_ERROR_TITLE, PageErrorPanel } from '@/components/page-error';

// Rendered by vinext in place of any page that throws while it renders.
export default function PageError() {
  return (
    <HubShell active="" title={PAGE_ERROR_TITLE}>
      <PageErrorPanel />
    </HubShell>
  );
}
