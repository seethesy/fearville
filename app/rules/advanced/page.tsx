import type { Metadata } from 'next';
import { ChevronLeft } from 'lucide-react';
import AppLink from '@/components/app-link';
import { AdvancedRulesBrowser } from '@/components/hub/rules-browser';
import { HubShell } from '@/components/hub/shell';
import { ADVANCED_RULES } from '@/lib/game/rules-reference';

export const metadata: Metadata = { title: `${ADVANCED_RULES} · Fearville` };

export default function AdvancedRulesPage() {
  return (
    <HubShell active="Rules">
      <p className="advanced-back">
        <AppLink className="phase-back" href="/rules">
          <ChevronLeft aria-hidden="true" />
          Rules
        </AppLink>
      </p>
      <div className="hub-title">
        <h1>{ADVANCED_RULES}</h1>
      </div>
      <AdvancedRulesBrowser />
    </HubShell>
  );
}
