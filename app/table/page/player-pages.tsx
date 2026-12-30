'use client';
// The table's pages beside the game that a player opens from the bar, from
// More or from their own card: their appearance, the rules and the settings.
import { useEffect, useState } from 'react';
import { AdvancedRulesInTab } from '@/components/advanced-rules';
import AppLink from '@/components/app-link';
import { AvatarPicker } from '@/components/avatar-picker';
import { LobbyExit } from '@/components/hub/lobby-exit';
import {
  SettingsGroup,
  SettingsPanel,
  SignOutButton,
} from '@/components/hub/settings';
import { RulesReference } from '@/components/rules-reference';
import { TableMembership } from '@/components/table-membership';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { SECTION_IDS, curseAnchor } from '@/lib/game/rules-reference';
import { catalogScript } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import type { TableContext } from './display.tsx';

/** The open tab of the table. */
export type TablePage = {
  tab: string;
  /** Where the way back leads, when that is not the game itself. */
  under?: string;
  /** The entry the rules open on. */
  anchor?: string;
  /** Counts the times the rules were asked for, so each opens them anew. */
  asked?: number;
};

/**
 * The rules' entry for what a player's own card says: their role, the first of
 * a Fractured player's two, or the curse of an Amnesiac, who knows no role.
 */
export function ownRulesAnchor(game: GameView) {
  const { character } = game;
  if (!character) return undefined;
  const role = character.id || character.roles?.[0]?.id;
  if (role) return `role-${role}`;
  return character.curse
    ? curseAnchor(catalogScript(game.script), character.curse.id)
    : undefined;
}

/** A player's picture at this table, and in the lobby their name too. */
export function AppearancePage({
  game,
  refresh,
}: Pick<TableContext, 'game' | 'refresh'>) {
  if (game.host) return null;
  return (
    <>
      <AvatarPicker
        key={'avatar:' + game.code + game.me}
        game={game}
        refresh={refresh}
      />
      {game.phase === 'lobby' && (
        <TableMembership
          key={game.code + game.me}
          game={game}
          refresh={refresh}
          cosmetic
        />
      )}
    </>
  );
}

/** The rules, on the table's script or the entry they were opened on. Advanced
 * Rules opens in their place, so nobody leaves the table to read it. */
export function RulesPage({
  game,
  riteGuides,
  rulesPage,
}: Pick<TableContext, 'game' | 'riteGuides' | 'rulesPage'>) {
  const { asked } = rulesPage;
  const [visit, setVisit] = useState<{
    asked: typeof asked;
    open: boolean;
    /** The entry Advanced Rules opens on. */
    anchor?: string;
  }>();
  // Rules opened anew, from the player's own card, start on Rules.
  const advanced = visit?.asked === asked ? visit : undefined;
  const cameBack = advanced?.open === false;
  useEffect(() => {
    // Back at the row that led there.
    if (cameBack)
      document
        .querySelector<HTMLElement>(`#${SECTION_IDS.advanced} button`)
        ?.focus();
  }, [cameBack]);
  return (
    <div data-tutorial="rules-panel">
      {advanced?.open ? (
        <AdvancedRulesInTab
          table={game.script}
          openOn={advanced.anchor}
          onClose={() => setVisit({ asked, open: false })}
        />
      ) : (
        <>
          <AppLink className="quiet-link" href="/rules">
            Open the full reference page →
          </AppLink>
          <RulesReference
            key={asked}
            table={game.script}
            riteGuides={riteGuides}
            strength={game.host}
            openOn={cameBack ? undefined : rulesPage.anchor}
            onAdvanced={(anchor) => setVisit({ asked, open: true, anchor })}
          />
        </>
      )}
    </div>
  );
}

/** The settings, and for a player the way to leave the table for good. */
export function TableSettings({
  game,
  settingsOpen,
  setSettingsOpen,
}: Pick<TableContext, 'game' | 'settingsOpen' | 'setSettingsOpen'>) {
  return (
    <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
      <DialogContent className="settings-dialog">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
        </DialogHeader>
        <SettingsPanel />
        {!game.host && (
          <SettingsGroup title="Your seat">
            {game.phase === 'lobby' || game.phase === 'ended' ? (
              <LobbyExit game={game} />
            ) : (
              <p className="hint">
                You can’t leave in the middle of a game. Home keeps your seat,
                and you can come back to it at any time.
              </p>
            )}
          </SettingsGroup>
        )}
        <SignOutButton />
      </DialogContent>
    </Dialog>
  );
}
