'use client';
/* oxlint-disable next/no-img-element -- The card back is one small local file. */
// The player's own character card: dealt face down over the page on the first
// night and after a change, then kept as a small face-down card in the top bar
// that opens it from every page of the table.
import { useState } from 'react';
import { NightIntroduction } from '@/components/night-introduction';
import { RoleRevealCard } from '@/components/role-reveal-card';
import { SphinxGlimpse } from '@/components/sphinx-glimpse';
import { useTutorialBlocker } from '@/components/tutorials/provider';
import type { GameView } from '@/lib/game/view';
import type { TableContext } from './display.tsx';
import { EveryRole } from './every-role.tsx';
import { ownRulesAnchor } from './player-pages.tsx';
import { useOwnCard } from './turned-card.ts';

type Reveal = Pick<TableContext, 'game' | 'revealed' | 'setRevealed'>;

const SMALL_CARD = 'own-card';
const smallCard = () => document.getElementById(SMALL_CARD);

/** The small card. It is the same for every player: anyone may glance at it. */
export function OwnCardButton({ game, revealed, setRevealed }: Reveal) {
  if (game.host || !game.character) return null;
  return (
    <button
      type="button"
      id={SMALL_CARD}
      className="shell-button table-own-card"
      data-tutorial="character-reveal"
      aria-label="Reveal my character"
      title="Your character"
      aria-haspopup="dialog"
      aria-expanded={revealed}
      onClick={() => setRevealed(true)}
    >
      <img src="/marks/card-back.webp" alt="" width="28" height="41" />
      <span className="shell-label">My character</span>
    </button>
  );
}

/** The card itself, over whichever page is open. */
export function OwnCard({
  game,
  revealed,
  setRevealed,
  openOwnRules,
  refresh,
  held,
}: Reveal & {
  openOwnRules: TableContext['openOwnRules'];
  refresh: () => Promise<void>;
  /** A moment plays over the page: a dealt card waits for it. */
  held: boolean;
}) {
  const card = useOwnCard(game);
  // The dealt card the player put away unseen; the small card still opens it.
  const [putAway, setPutAway] = useState<number | null>(null);
  const dealt = card.dealt && !revealed && !held && putAway !== card.seal;
  // Wukong's list of everybody's roles opens as the card is put away.
  const [naming, setNaming] = useState(false);
  useTutorialBlocker('own-card', dealt || revealed || naming);
  if (game.host || !game.character) return null;
  const own = (
    <RoleRevealCard
      // A changed card is a new one, dealt face down.
      key={card.seal}
      character={game.character}
      dead={game.deadRoles}
      held={game.wukong}
      onNameRoles={() => {
        setRevealed(false);
        setNaming(true);
      }}
      script={game.script}
      open={dealt || (revealed && !(card.dealt && held))}
      dealt={dealt}
      onTurn={() => setRevealed(true)}
      onFace={card.turned}
      onRules={() => openOwnRules(ownRulesAnchor(game))}
      onClose={() => {
        setPutAway(card.seal);
        setRevealed(false);
      }}
      finalFocus={smallCard}
    />
  );
  if (!game.wukong) return own;
  return (
    <>
      {own}
      <EveryRole
        {...{ game, refresh }}
        open={naming}
        onClose={() => setNaming(false)}
      />
    </>
  );
}

/**
 * What the first night shows a player besides their choice. It names their
 * role, so it waits until they have turned their card over; the introduction
 * is not shown again once they have read it on the card.
 */
export function FirstNightNews({ game, now }: { game: GameView; now: number }) {
  const card = useOwnCard(game);
  if (card.dealt) return null;
  const { glimpse, nightIntroduction } = game;
  return (
    <>
      {glimpse && (
        <SphinxGlimpse key={glimpse.id} glimpse={glimpse} now={now} />
      )}
      {nightIntroduction && !card.read && (
        <NightIntroduction
          key={nightIntroduction.id}
          information={nightIntroduction}
          onRead={card.turned}
          finalFocus={smallCard}
        />
      )}
    </>
  );
}
