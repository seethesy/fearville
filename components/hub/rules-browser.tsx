'use client';
import { useState } from 'react';
import { RulesReference, RoleTeams } from '@/components/rules-reference';
import {
  REFERENCE_TABS,
  type ReferenceScript,
  type ReferenceTab,
} from '@/lib/game/rules-reference';

const ALL_GUIDES = ['board', 'grid', 'ritual', 'lab'];
const SCRIPT_TABS = REFERENCE_TABS.filter(
  (t): t is { id: ReferenceScript; label: string } => t.id !== 'rules',
);

// The public rules: a Rules tab with what every script shares, then one tab
// per script. The home page's role list shows the script tabs only.
export function RulesBrowser({ rolesOnly = false }: { rolesOnly?: boolean }) {
  const [tab, setTab] = useState<ReferenceTab>('rules');
  const [script, setScript] = useState<ReferenceScript>('horrors');
  if (rolesOnly)
    return (
      <div className="rules-browser">
        <fieldset className="script-tabs" aria-label="Choose a script">
          {SCRIPT_TABS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              className={script === id ? 'primary' : 'secondary'}
              aria-pressed={script === id}
              onClick={() => setScript(id)}
            >
              {label}
            </button>
          ))}
        </fieldset>
        <RoleTeams script={script} />
      </div>
    );
  return (
    <div className="rules-browser">
      <RulesReference
        common={tab === 'rules'}
        script={tab === 'rules' ? undefined : tab}
        riteGuides={ALL_GUIDES}
        tabs={{ active: tab, onSelect: setTab }}
      />
    </div>
  );
}
