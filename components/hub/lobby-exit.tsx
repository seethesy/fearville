'use client';
import { useState } from 'react';
import type { GameView } from '@/lib/game/view';
import { goFromHere } from '@/lib/page-change';
import { LogOut } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from '@/components/ui/alert-dialog';
export function LobbyExit({ game }: { game: GameView }) {
  const [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const canExit =
    game.phase === 'lobby' || (!game.host && game.phase === 'ended');
  async function leave() {
    const go = goFromHere();
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: game.host ? 'deleteLobby' : 'leaveLobby',
        }),
      });
      const d = (await r.json()) as { error?: string };
      if (!r.ok) throw Error(d.error || 'Unable to leave.');
      go('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to leave.');
      setBusy(false);
    }
  }
  // Home is in the navigation; only leaving for good needs a button here.
  if (!canExit) return null;
  return (
    <div className="lobby-exits">
      <button className="danger" onClick={() => setConfirm(true)}>
        <LogOut size={16} />
        {game.host ? 'Close lobby for everyone' : 'Leave lobby'}
      </button>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {game.host
                ? 'Close this lobby for everyone?'
                : 'Leave this lobby?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {game.host
                ? 'This removes the lobby and ends everyone’s access. Completed games stay in account history. To keep the lobby, cancel and choose Home.'
                : 'Your seat and access will be removed. You can join again while the lobby is open. To keep your seat, cancel and choose Home.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <button
              className="danger"
              disabled={busy}
              onClick={() => void leave()}
            >
              {busy ? 'Closing…' : game.host ? 'Close lobby' : 'Leave lobby'}
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
