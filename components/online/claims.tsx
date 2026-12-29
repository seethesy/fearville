'use client';
// A deliberate claim in the Village Square of a table the AI Storyteller
// runs: which role a player says they are, whom they suspect or whom they
// trust. The player picks and the table writes the sentence, so there is
// nothing to misread. A claim can be a lie, and it does nothing in the game.
import { useRef, useState, type Ref } from 'react';
import { BubblePicker } from '@/components/bubble-picker';
import { RoleTiles } from '@/components/role-sheet';
import { PlayerTile, PlayerTiles } from '@/components/table-marks/player-tile';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Sheet } from '@/components/ui/sheet';
import {
  claimRoles,
  claimText,
  type PublicClaim,
} from '@/lib/game/online/claims';
import type { TextMessage } from '@/lib/game/online/text';
import type { GameView } from '@/lib/game/view';
import { ActionButton } from './houses.tsx';
import { speakerName } from './status.ts';

/** Says a claim to everyone. Resolves with why it was refused, or ''. */
export type SayClaim = (claim: PublicClaim) => Promise<string>;

type Kind = Exclude<PublicClaim['kind'], 'retract'>;
const KINDS: { value: Kind; label: string }[] = [
  { value: 'role', label: 'I am…' },
  { value: 'accuse', label: 'I suspect…' },
  { value: 'defend', label: 'I trust…' },
];

/** The claim these picks make, or null while something is missing. */
const claimOf = (kind: Kind, pick: string): PublicClaim | null =>
  !pick ? null : kind === 'role' ? { kind, role: pick } : { kind, about: pick };

/** The button beside the composer's Send, and the sheet it opens. */
export function MakeClaim({
  ref,
  game,
  say,
  disabled,
}: {
  ref?: Ref<HTMLButtonElement>;
  game: GameView;
  say: SayClaim;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        ref={ref}
        type="button"
        className="secondary"
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        Make a claim
      </button>
      {open && (
        <ClaimSheet
          game={game}
          say={say}
          disabled={disabled}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function ClaimSheet({
  game,
  say,
  disabled,
  onClose,
}: {
  game: GameView;
  say: SayClaim;
  disabled: boolean;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<Kind>('role');
  const [pick, setPick] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const claim = claimOf(kind, pick);
  const words =
    claim &&
    claimText(claim, game.me, (seat) => speakerName(game.players, seat));
  const choose = (value: string) => {
    setPick(value);
    setError('');
  };
  async function send() {
    if (!claim) return;
    setSending(true);
    const refused = await say(claim);
    setSending(false);
    setError(refused);
    if (!refused) onClose();
  }
  return (
    <Sheet
      open
      onOpenChange={(next) => {
        if (!next && !sending) onClose();
      }}
      title="Make a claim"
      tools={
        <BubblePicker
          label="What do you say?"
          kind="plain"
          options={KINDS}
          value={kind}
          onChange={(value) => {
            setKind(value as Kind);
            choose('');
          }}
          disabled={sending}
        />
      }
      footer={
        <>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <p className="claim-words">
            <output>
              {words ? `Everyone will read: “${words}”` : 'Nothing chosen yet.'}
            </output>
          </p>
          <ActionButton
            className="primary full"
            pending={sending}
            disabled={disabled || !claim}
            onClick={() => void send()}
          >
            Say it to everyone
          </ActionButton>
        </>
      }
    >
      <p className="hint">
        True or not, it is yours to say. It changes nothing in the game.
      </p>
      {kind === 'role' ? (
        <RoleTiles
          label="Which role?"
          roles={claimRoles(
            game.script,
            game.players.length,
            game.character?.id,
          )}
          value={pick}
          onPick={choose}
        />
      ) : (
        <PlayerTiles label="Which player?">
          {game.players
            .filter(
              (p) => !p.departed && (kind === 'defend' || p.id !== game.me),
            )
            .map((p) => (
              <PlayerTile
                key={p.id}
                player={{
                  id: p.id,
                  name: p.id === game.me ? 'You' : p.name,
                  avatar: p.avatar,
                  backdrop: p.backdrop,
                  dead: !p.alive,
                }}
                chosen={p.id === pick}
                onChoose={() => choose(p.id)}
              />
            ))}
        </PlayerTiles>
      )}
    </Sheet>
  );
}

/**
 * Asks before a claim is taken back, which everyone reads too. The button
 * that asked goes with the claim, so focus then moves to `next`.
 */
export function TakeBack({
  message,
  say,
  disabled,
  onClose,
  next,
}: {
  message: TextMessage;
  say: SayClaim;
  disabled: boolean;
  onClose: () => void;
  next: () => HTMLElement | null;
}) {
  const done = useRef(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !sending) onClose();
      }}
    >
      <AlertDialogContent
        className="action-dialog"
        finalFocus={() => (done.current && next()) || true}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>Take back this claim?</AlertDialogTitle>
          <AlertDialogDescription>
            Everyone will read that you take back “{message.text}” What you said
            stays in the Village Square, marked as taken back.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={sending}>Cancel</AlertDialogCancel>
          <ActionButton
            className="primary"
            pending={sending}
            disabled={disabled}
            onClick={async () => {
              setSending(true);
              const refused = await say({ kind: 'retract', of: message.id });
              setSending(false);
              setError(refused);
              done.current = !refused;
              if (!refused) onClose();
            }}
          >
            Take it back
          </ActionButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
