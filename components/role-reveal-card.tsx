'use client';
/* oxlint-disable next/no-img-element -- Local supplied logo. */
import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';
import { EyeOff } from 'lucide-react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { RoleIcon } from '@/components/role-icon';
import { AbilityMark } from '@/components/ability-mark';
import { revealKind } from '@/lib/game/ability-kinds';
import { RoleAbility, RoleName } from '@/components/role-text';
import { useReducedMotion } from '@/hooks/use-motion';
import type { GameView } from '@/lib/game/view';
import { MOTION } from '@/lib/motion';
import { playSound } from '@/components/hub/sound';
import {
  revealFaceShown,
  revealHidePhase,
  revealNext,
  revealOpenPhase,
  type RevealPhase,
} from '@/lib/role-reveal';

type Character = NonNullable<GameView['character']>;

const TIMING = {
  '--reveal-rise': `${MOTION.revealRise}ms`,
  '--reveal-turn': `${MOTION.revealTurn}ms`,
} as CSSProperties;

/**
 * The player's character as a card over the dimmed page. It opens only from
 * the player's own press: it arrives back up (the logo, the same for every
 * player), then turns to its face. The face's role content is rendered only
 * once the turn starts, so nothing on the page or the card's back differs by
 * role before then. Hide, Escape or leaving the app turns it back and closes
 * it. With less motion it opens face up and closes at once.
 */
export function RoleRevealCard({
  character,
  open,
  onClose,
  trigger,
}: {
  character: Character;
  open: boolean;
  onClose: () => void;
  /** The Reveal button, which takes focus back when the card closes. */
  trigger: RefObject<HTMLButtonElement | null>;
}) {
  const reduced = useReducedMotion();
  // Mounting already open (the day turning to night under an open card)
  // keeps the face up; only the player's press turns the card.
  const [phase, setPhase] = useState<RevealPhase>(open ? 'face' : 'closed');
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    setPhase(open ? revealOpenPhase(reduced) : 'closed');
  }
  const hideRef = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const next = revealNext(phase);
    if (!next) return;
    const timer = window.setTimeout(() => {
      if (next.phase === 'closed') close.current();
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
    if (phase === 'turning' || (phase === 'face' && was === 'closed'))
      playSound('role.reveal');
  }, [phase]);
  // Focus moves to Hide once the face is up; it reads out the character.
  useEffect(() => {
    if (phase === 'face') hideRef.current?.focus();
  }, [phase]);
  const hide = () => {
    const next = revealHidePhase(phase, reduced);
    if (next === 'closed') onClose();
    else setPhase(next);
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
        aria-label="Your character"
        data-phase={phase}
        style={TIMING}
        initialFocus={() => (faceShown ? hideRef.current : true)}
        finalFocus={trigger}
      >
        <div className="role-reveal-scrim" aria-hidden="true" />
        <div className="role-reveal-card">
          <div className="role-reveal-turn">
            <div
              className="role-reveal-side notched role-reveal-back"
              aria-hidden={faceShown || undefined}
              inert={faceShown || undefined}
            >
              <img src="/fearville-logo.webp" alt="" width="88" height="88" />
              <h2>Your character</h2>
              <p className="role-reveal-note">Keep your screen to yourself.</p>
            </div>
            <div
              className="role-reveal-side notched role-reveal-face"
              aria-hidden={!faceShown || undefined}
              inert={!faceShown || undefined}
            >
              {faceShown && (
                <>
                  <div id={faceId} className="role-reveal-details">
                    {character.id && (
                      <span className="role-reveal-icon">
                        {/* The viewer's own role, whose team the card names. */}
                        <RoleIcon role={character.id} tone="team" />
                        {/* A role with no night choice card shows its
                            ability's mark here, still. */}
                        {revealKind(character.id) && (
                          <AbilityMark kind={revealKind(character.id)!} />
                        )}
                      </span>
                    )}
                    <h2>
                      <RoleName
                        id={character.id ?? ''}
                        fallback={character.name}
                      />
                    </h2>
                    <p className="alignment">{character.alignment} team</p>
                    <p>
                      <RoleAbility
                        id={character.id}
                        fallback={character.description}
                      />
                    </p>
                  </div>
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
                </>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
