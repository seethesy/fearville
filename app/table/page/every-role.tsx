'use client';
import { useState } from 'react';
import { ActionLabel } from '@/components/action-label';
import { NightGuesses, type Guess } from '@/components/night-choice/guesses';
import { Sheet } from '@/components/ui/sheet';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import type { GameView } from '@/lib/game/view';

const FAILED = 'Unable to send. Try again.';

/**
 * Wukong's list: a role for every other player, sent in as often as they like.
 * The answer says only whether the whole of it is right.
 */
export function EveryRole({
  game,
  open,
  onClose,
  refresh,
}: {
  game: GameView;
  open: boolean;
  onClose: () => void;
  refresh: () => Promise<void>;
}) {
  const actionFetch = useTableActions();
  const online = useTableOnline();
  const list = game.wukong?.list ?? null;
  const members = game.players.filter((p) => p.id !== game.me && !p.departed);
  // What was picked here, over the last list sent in.
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const sent = (id: string) => list?.roles.find((x) => x.player === id)?.role;
  const rows: Guess[] = members.map((p) => ({
    player: p.id,
    role: picked[p.id] ?? sent(p.id) ?? '',
  }));
  const left = rows.filter((r) => !r.role).length;
  const judged = !!list && rows.every((r) => r.role === sent(r.player));
  async function send() {
    setSending(true);
    setError('');
    try {
      const r = await actionFetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'wukongGuess',
          ...(game.sandboxHost ? { pov: game.me } : {}),
          roles: Object.fromEntries(rows.map((x) => [x.player, x.role])),
        }),
      });
      const d = (await r.json()) as { error?: string };
      if (!r.ok) throw Error(d.error || FAILED);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : FAILED);
    } finally {
      setSending(false);
    }
  }
  const says = list?.right
    ? 'Every role is right. You have won.'
    : 'Not every role is right.';
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title="Every player’s role"
      footer={
        <>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <output
            className={judged && !sending ? 'every-role-says' : 'sr-only'}
          >
            {judged && !sending ? says : ''}
          </output>
          <button
            type="button"
            className={'primary full' + (sending ? ' action-pending' : '')}
            disabled={!!left || judged || sending || !online}
            onClick={() => void send()}
          >
            <ActionLabel state={sending ? 'sending' : 'idle'}>
              {left
                ? `${left} ${left === 1 ? 'role' : 'roles'} left to name`
                : judged
                  ? 'Change a role to send again'
                  : 'Send in every role'}
            </ActionLabel>
          </button>
        </>
      }
    >
      <p>
        If all of them are right you win. If not, you hear only that, and you
        can try again whenever you like. A guess is right when it names the role
        a player really has now, whatever curse or mask they have.
      </p>
      <NightGuesses
        game={game}
        prompt={{
          guesses: 'members',
          members: members.map(({ id, name }) => ({ id, name })),
          options: [],
        }}
        rows={rows}
        busy={sending || !online || !!list?.right}
        onChange={(next) => {
          setPicked(Object.fromEntries(next.map((x) => [x.player, x.role])));
          setError('');
        }}
      />
    </Sheet>
  );
}
