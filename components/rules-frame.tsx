'use client';
// The frame both pages of the rules reference stand in: the shop signs that
// choose a script, a search, the section list and the floating buttons.
import { useRef, useState, type ReactNode } from 'react';
import { GlossaryExamples } from './glossary-text';
import { useRemoteSwitches } from './remote-switches';
import {
  ReferenceNavProvider,
  RulesFind,
  RulesFloatingButtons,
  RulesIndexPanel,
} from './rules-navigation';
import { SoonTitle } from './coming-soon';
import { ShopSigns, scriptSigns, type ShopSign } from './shop-signs';
import { useLiveText } from './text-context';
import { publicEnabled } from '@/lib/flags/catalog';
import {
  everyScripts,
  type ReferenceScript,
  type ReferenceSection,
  type TextLookup,
} from '@/lib/game/rules-reference';
import { catalogScript, isPlusScript, type RoleScript } from '@/lib/game/types';

export type RulesFrameProps = {
  /** The page starts on the table’s script. */
  table?: RoleScript;
  /** Outside a table: the script to start on, if the app offers it. */
  start?: ReferenceScript;
  /** Called with each script the viewer goes to. */
  onScript?: (script: ReferenceScript) => void;
  /** The anchor of the entry to start on, such as a player's own role. */
  openOn?: string;
};

/** What the chosen sign shows: a script or, over the script chosen before it,
 * the one that is still to come. */
type Shown = { script: ReferenceScript; soon?: boolean };

/** The sign the viewer picked, else the script the page starts on. A table that
 * changes its script starts over on the new one. */
function useShown(table: string | undefined, start: ReferenceScript) {
  const [pick, setPick] = useState<Shown & { table?: string }>();
  const shown: Shown = pick && pick.table === table ? pick : { script: start };
  return [shown, (next: Shown) => setPick({ ...next, table })] as const;
}

/** A page of the rules. It never takes a game's state and never shows an
 * assigned role; a Standard table's page has no Plus role. */
export function RulesFrame({
  table,
  start = 'horrors',
  onScript,
  openOn,
  soonSign,
  sectionsOf,
  onElsewhere,
  children,
}: RulesFrameProps & {
  /** The sign of a script that is still to come, after the others. */
  soonSign?: ShopSign;
  sectionsOf: (
    view: { script: ReferenceScript; includePlus: boolean },
    text: TextLookup,
  ) => ReferenceSection[];
  /** Called with an anchor that is not on this page, or leads off it. */
  onElsewhere?: (anchor: string, includePlus: boolean) => void;
  children: (
    script: ReferenceScript,
    view: { includePlus: boolean; soon: boolean },
  ) => ReactNode;
}) {
  const live = useLiveText();
  const switches = useRemoteSwitches();
  const offered = (id: string) => publicEnabled(switches, `script.${id}`);
  const open = scriptSigns(offered).map(({ id }) => id as ReferenceScript);
  const [{ script, soon = false }, show] = useShown(
    table,
    table
      ? catalogScript(table)
      : open.includes(start)
        ? start
        : (open[0] ?? start),
  );
  // The script in view always has its sign: a table's own script, or one a
  // link points into, may no longer be on offer.
  const signs = scriptSigns((id) => offered(id) || id === script);
  const choose = (next: ReferenceScript) => {
    show({ script: next });
    onScript?.(next);
  };
  const root = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const includePlus = !table || isPlusScript(table);
  const pageOf = (id: ReferenceScript) =>
    sectionsOf({ script: id, includePlus }, live);
  return (
    <GlossaryExamples.Provider value={includePlus}>
      <ReferenceNavProvider
        key={table}
        script={soon ? undefined : script}
        scripts={signs}
        onScript={choose}
        sectionsOf={(id) => (id ? pageOf(id) : everyScripts(pageOf(script)))}
        onElsewhere={(anchor) => onElsewhere?.(anchor, includePlus)}
        openOn={openOn}
        root={root}
        end={end}
      >
        <div className="rules-reference" ref={root}>
          <ShopSigns
            label="Script"
            signs={soonSign ? [...signs, soonSign] : signs}
            value={soon && soonSign ? soonSign.id : script}
            onChange={(id) =>
              id === soonSign?.id
                ? show({ script, soon: true })
                : choose(id as ReferenceScript)
            }
          />
          {soon && <SoonTitle />}
          <div className="rules-layout">
            <div className="rules-main">
              <RulesFind />
              {children(script, { includePlus, soon })}
              <RulesFloatingButtons />
              <div className="rules-end" ref={end} />
            </div>
            <RulesIndexPanel />
          </div>
        </div>
      </ReferenceNavProvider>
    </GlossaryExamples.Provider>
  );
}
