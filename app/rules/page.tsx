import { HubShell } from '@/components/hub/shell';
import { RulesBrowser } from '@/components/hub/rules-browser';
export default function Rules() {
  return (
    <HubShell active="Rules">
      <h1 className="sr-only">Rules</h1>
      <RulesBrowser />
    </HubShell>
  );
}
