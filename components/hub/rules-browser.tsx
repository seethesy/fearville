'use client';
import { useState } from 'react';
import { RulesReference } from '@/components/rules-reference';
import { type ReferenceTab } from '@/lib/game/rules-reference';

const ALL_GUIDES = ['board', 'grid', 'ritual', 'lab'];

// The public rules: a Rules tab with what every script shares, then one tab
// per script.
export function RulesBrowser() {
  const [tab, setTab] = useState<ReferenceTab>('rules');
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
