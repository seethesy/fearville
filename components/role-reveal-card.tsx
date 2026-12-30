'use client';
/* oxlint-disable next/no-img-element -- Local supplied logo. */
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { EyeOff } from 'lucide-react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { RoleIcon } from '@/components/role-icon';
import { AbilityMark } from '@/components/ability-mark';
import { revealKind } from '@/lib/game/ability-kinds';
import { GlossaryText } from '@/components/glossary-text';
import { RoleAbility, RoleName } from '@/components/role-text';
import { RoleTipsPanel } from '@/components/role-tips';
import { WukongCard, type Holdings } from '@/components/wukong-card';
import { useReducedMotion } from '@/hooks/use-motion';
import type { GameView } from '@/lib/game/view';
import { role } from '@/lib/game/types';
import { MOTION } from '@/lib/motion';
import { playSound } from '@/components/hub/sound';
import {
  revealFaceShown,
  revealHidePhase,
  revealNext,
  revealOpenPhase,
  revealTurnPhase,
  type RevealPhase,
} from '@/lib/role-reveal';

type Character = NonNullable<GameView['character']>;
type DeadRoles = GameView['deadRoles'];

const TIMING = {
  '--reveal-rise': `${MOTION.revealRise}ms`,
  '--reveal-turn': `${MOTION.revealTurn}ms`,
} as CSSProperties;

/**
 * The player's character as a card over the dimmed page. Opened by the
 * player's own press it arrives back up (the same back for every player),
 * then turns to its face. A dealt card lies back up until the player taps it:
 * it never turns by itself, and it can be put away unseen. The face's role
 * content is rendered only once the turn starts, so nothing on the page or
 * the card's back differs by role before then. Hide, Escape, a tap beside the
 * card or leaving the app turns it back and closes it. With less motion it
 * changes at once.
 */
export function RoleRevealCard({
  character,
  dead,
  held,
  onNameRoles,
  script,
  open,
  dealt = false,
  onTurn,
  onFace,
  onRules,
  onClose,
  finalFocus,
}: {
  character: Character;
  /** Who the dead players were, for a character that learns it (Loki). */
  dead?: DeadRoles;
  /** The abilities and lives a character has gained (Wukong). */
  held?: Holdings | null;
  /** Opens the list they name everybody's role in. */
  onNameRoles?: () => void;
  /** The table's script, whose tips for the role can be edited. */
  script?: string;
  open: boolean;
  /** Lies face down until it is tapped. */
  dealt?: boolean;
  /** The player tapped a dealt card. */
  onTurn?: () => void;
  /** The face is up, or was as the card closed. */
  onFace?: () => void;
  /** Opens the rules on this character; without it there is no such button. */
  onRules?: () => void;
  onClose: () => void;
  /** What takes focus back when the card closes: the small card. */
  finalFocus: () => HTMLElement | null;
}) {
  const reduced = useReducedMotion();
  // Mounting already open (the day turning to night under an open card)
  // keeps the face up; only the player's press turns the card.
  const opening = dealt ? ('dealt' as const) : revealOpenPhase(reduced);
  const [phase, setPhase] = useState<RevealPhase>(
    open ? (dealt ? 'dealt' : 'face') : 'closed',
  );
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    setPhase(open ? opening : 'closed');
  }
  const hideRef = useRef<HTMLButtonElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const events = useRef({ onClose, onFace });
  useEffect(() => {
    events.current = { onClose, onFace };
  });
  useEffect(() => {
    const next = revealNext(phase);
    if (!next) return;
    const timer = window.setTimeout(() => {
      if (next.phase === 'closed') events.current.onClose();
      else setPhase(next.phase);
    }, next.after);
    return () => window.clearTimeout(timer);
  }, [phase]);
  // The reveal sounds on this phone as the card turns (at once with less
  // motion, where it opens face up), once per press; never when the card
  // mounts already open.
  const shownPhase = useRef(phase);
  useEffect(() => {
    const was = shownPhase.current;
    shownPhase.current = phase;
    if (
      phase === 'turning' ||
      (phase === 'face' && (was === 'closed' || was === 'dealt'))
    )
      playSound('role.reveal');
  }, [phase]);
  // Focus moves to Hide once the face is up; it reads out the character.
  useEffect(() => {
    if (phase !== 'face') return;
    hideRef.current?.focus();
    events.current.onFace?.();
  }, [phase]);
  const hide = () => {
    if (phase === 'face') onFace?.();
    const next = revealHidePhase(phase, reduced);
    if (next === 'closed') onClose();
    else setPhase(next);
  };
  const turn = () => {
    onTurn?.();
    setPhase(revealTurnPhase(reduced));
  };
  const faceShown = revealFaceShown(phase);
  const faceId = useId();
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) hide();
      }}
    >
      <DialogContent
        className="role-reveal"
        showCloseButton={false}
        aria-label={
          phase === 'dealt' ? 'Your card, face down' : 'Your character'
        }
        data-phase={phase}
        style={TIMING}
        initialFocus={() =>
          (faceShown ? hideRef.current : dealt ? backRef.current : null) ?? true
        }
        finalFocus={finalFocus}
      >
        {/* Assistive technology closes the card with Hide or Escape. */}
        {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
        <div className="role-reveal-scrim" aria-hidden="true" onClick={hide} />
        <h2 className="role-reveal-title" hidden={phase !== 'dealt'}>
          Your character
        </h2>
        <div className="role-reveal-card">
          <div className="role-reveal-turn">
            <button
              ref={backRef}
              type="button"
              className="role-reveal-side role-reveal-back"
              aria-label="Turn your card over"
              inert={phase !== 'dealt' || undefined}
              onClick={turn}
            >
              <img
                src="/marks/card-back.webp"
                alt=""
                width="440"
                height="640"
              />
            </button>
            <div
              className="role-reveal-side notched role-reveal-face"
              aria-hidden={!faceShown || undefined}
              inert={!faceShown || undefined}
            >
              {faceShown && (
                <>
                  <CardFace
                    id={faceId}
                    {...{ character, dead, held, onNameRoles, script }}
                  />
                  <div className="role-reveal-actions">
                    {onRules && (
                      <button
                        type="button"
                        className="secondary"
                        onClick={onRules}
                      >
                        Rules
                      </button>
                    )}
                    <button
                      ref={hideRef}
                      type="button"
                      className="secondary"
                      aria-label="Hide character"
                      aria-describedby={faceId}
                      onClick={hide}
                    >
                      <EyeOff aria-hidden="true" />
                      Hide
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
        {phase === 'dealt' && (
          <div className="role-reveal-dealt">
            <p>Tap your card when nobody else can see your screen.</p>
            <button type="button" className="secondary" onClick={onClose}>
              Not now
            </button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The real role of each dead player, as the viewer's ability tells them. */
function TheDead({ dead }: { dead: NonNullable<DeadRoles> }) {
  return (
    <section className="role-reveal-told">
      <h3>Roles of the dead</h3>
      {dead.length ? (
        <ul className="role-reveal-dead">
          {dead.map((d) => (
            <li key={d.player}>
              <RoleIcon role={d.role} tone="team" />
              <strong>{d.name}</strong>
              <RoleName id={d.role} fallback={role(d.role)?.name ?? ''} />
            </li>
          ))}
        </ul>
      ) : (
        <p>Nobody has died.</p>
      )}
    </section>
  );
}

/** What the card says: the only part of it that differs between players. */
function CardFace({
  id,
  character,
  dead,
  held,
  onNameRoles,
  script,
}: {
  id: string;
  character: Character;
  dead?: DeadRoles;
  held?: Holdings | null;
  onNameRoles?: () => void;
  script?: string;
}) {
  const icons = character.roles?.map((r) => r.id) ?? [character.id];
  const mark = revealKind(character.id);
  // An Amnesiac's curse is their whole card, and a Fractured player's shows
  // as their two roles; any other curse they know of has its own lines.
  const curse =
    character.curse && character.id && character.curse.id !== 'fractured'
      ? character.curse
      : null;
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- It scrolls.
    <div id={id} className="role-reveal-details" tabIndex={0}>
      <div className="role-reveal-icons">
        {icons.map(
          (own) =>
            own && (
              <span key={own} className="role-reveal-icon">
                {/* The viewer's own role, whose team the card names. */}
                <RoleIcon role={own} tone="team" />
                {/* A role with no night choice card shows its ability's
                    mark here, still. */}
                {mark && <AbilityMark kind={mark} />}
              </span>
            ),
        )}
      </div>
      <h2>
        <RoleName id={character.id ?? ''} fallback={character.name} />
      </h2>
      <p className="alignment">{character.alignment} team</p>
      {character.roles ? (
        character.roles.map((r) => (
          <p key={r.id}>
            <strong>
              <RoleName id={r.id} fallback={r.name} />:
            </strong>{' '}
            <RoleAbility id={r.id} fallback={r.description} />
          </p>
        ))
      ) : (
        <p>
          <RoleAbility id={character.id} fallback={character.description} />
        </p>
      )}
      {curse && (
        <p>
          <strong>{curse.name} curse:</strong>{' '}
          <GlossaryText text={curse.description} />
        </p>
      )}
      {!!character.told?.length && (
        <section className="role-reveal-told">
          <h3>Told on the first night</h3>
          {character.told.map((text) => (
            <p key={text}>
              <GlossaryText text={text} />
            </p>
          ))}
        </section>
      )}
      {dead && <TheDead dead={dead} />}
      {held && <WukongCard {...{ held, onNameRoles }} />}
      <RoleTipsPanel
        tips={character.tips}
        script={script}
        roleId={character.id}
      />
    </div>
  );
}
