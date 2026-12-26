'use client';
import { useState } from 'react';
import { RulesReference } from '@/components/rules-reference';
import { useRemoteSwitches } from '@/components/remote-switches';
import { puzzleGamesOn } from '@/lib/flags/catalog';
import { type ReferenceTab } from '@/lib/game/rules-reference';

// The public rules: a Rules tab with what every script shares, then one tab
// per script. Only the puzzle games that are on have a guide.
export function RulesBrowser() {
  const guides = puzzleGamesOn(useRemoteSwitches());
  const [tab, setTab] = useState<ReferenceTab>('rules');
  return (
    <div className="rules-browser">
      <RulesReference
        common={tab === 'rules'}
        script={tab === 'rules' ? undefined : tab}
        riteGuides={guides}
        tabs={{ active: tab, onSelect: setTab }}
      />
    </div>
  );
}
