'use client';
import { useId, useRef, useState } from 'react';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { RESTRICT_IN_GAME } from '@/lib/game/online';
import type { GameView } from '@/lib/game/view';
import { useHouseAction } from './house-actions.ts';
import { ActionButton } from './houses.tsx';
import { ANNOUNCEMENT_LIMIT, chatRows } from './status.ts';
import { VoiceControls } from './voice-controls.tsx';

/**
 * The Storyteller's controls over an Online Play table's conversations, at
 * the top of the Village Square pane: an announcement to the whole table,
 * calling everyone back to the Square during Discovery and opening the
 * houses again, each player's chat restriction with its Lift, and, where
 * there is voice, speaking to everyone and muting (./voice-controls.tsx). Each
 * one acts in view of the table and none shows the Storyteller what is said
 * in a house. Closing one house is on the house's own row.
 */
export function TableControls({
  game,
  connected,
}: {
  game: GameView;
  connected: boolean;
}) {
  const { run, pending, error, clearError } = useHouseAction();
  const [dialog, setDialog] = useState<'' | 'announce' | 'recall' | 'chat'>('');
  const [draft, setDraft] = useState('');
  const [done, setDone] = useState('');
  // An announcement sent and not yet answered keeps its id, so sending the
  // same words again is the same announcement.
  const unanswered = useRef<{ id: string; text: string } | null>(null);
  const title = useId();
  const online = game.online;
  const control = online?.control;
  if (!online || !control) return null;
  const transcript = online.transcript;
  const busy = !!pending || !connected;
  const discovery = !!online.directory;
  const recalled = !!online.directory?.recalled;
  const rows = chatRows(game.players, control.restricted);
  // A restriction holds a seat for the game in play; the lobby has none.
  const lobby = game.phase === 'lobby';
  const lobbyReason = title + '-lobby';
  const open = (next: typeof dialog) => {
    clearError();
    setDone('');
    setDialog(next);
  };
  const close = () => {
    if (!pending) setDialog('');
  };
  /** Restrict one player's chat, or lift the restriction. */
  const setChat = (player: string, restricted: boolean) =>
    run(
      {
        action: restricted ? 'restrictChat' : 'unrestrictChat',
        player,
        transcript,
      },
      'chat:' + player,
    );
  async function announce() {
    const text = draft.trim();
    if (!text) return;
    const message =
      unanswered.current?.text === text
        ? unanswered.current
        : { id: crypto.randomUUID(), text };
    unanswered.current = message;
    const sent = await run(
      { action: 'chat', to: 'all', text, messageId: message.id },
      'announce',
    );
    if (sent === null) return;
    unanswered.current = null;
    setDraft('');
    setDialog('');
    setDone('Announcement sent to the whole table.');
  }
  return (
    <section className="table-controls" aria-labelledby={title}>
      <h3 id={title}>Storyteller controls</h3>
      <p className="hint">
        These act on the table in view of everyone. None of them shows you what
        is said in a house.
      </p>
      <div className="house-actions">
        <button
          type="button"
          className="secondary"
          aria-haspopup="dialog"
          onClick={() => open('announce')}
        >
          Announce to the table
        </button>
        {discovery &&
          (recalled ? (
            <ActionButton
              pending={pending === 'reopen'}
              disabled={busy}
              onClick={async () => {
                setDone('');
                const sent = await run(
                  { action: 'reopenHouses', transcript },
                  'reopen',
                );
                if (sent !== null) setDone(sent);
              }}
            >
              Open the houses again
            </ActionButton>
          ) : (
            <button
              type="button"
              className="secondary"
              disabled={busy}
              aria-haspopup="dialog"
              onClick={() => open('recall')}
            >
              Call everyone to the Square
            </button>
          ))}
        <button
          type="button"
          className="secondary"
          aria-haspopup="dialog"
          onClick={() => open('chat')}
        >
          Players’ chat
        </button>
      </div>
      {error && !dialog && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {done && !dialog && (
        <p className="hint">
          <output>{done}</output>
        </p>
      )}
      {control.restricted.length > 0 && (
        <ul
          className="house-occupants"
          aria-label="Players whose chat is restricted"
        >
          {control.restricted.map((p) => (
            <li key={p.id}>
              <span className="house-person">
                {p.name}
                <small> Chat restricted</small>
              </span>
              <ActionButton
                className="row-action"
                pending={pending === 'chat:' + p.id}
                disabled={busy}
                aria-label={`Lift the chat restriction on ${p.name}`}
                onClick={() => void setChat(p.id, false)}
              >
                Lift
              </ActionButton>
            </li>
          ))}
        </ul>
      )}
      <VoiceControls game={game} connected={connected} />
      <Dialog
        open={dialog === 'announce'}
        onOpenChange={(next) => {
          if (!next) close();
        }}
      >
        <DialogContent className="action-dialog">
          <DialogHeader>
            <DialogTitle>Announce to the table</DialogTitle>
            <DialogDescription>
              Every player reads this wherever they are, in the Village Square
              or in a house, marked as a Storyteller announcement. It joins no
              conversation, and nothing said in a house comes back to you.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void announce();
            }}
          >
            <label className="field">
              Announcement
              <textarea
                rows={3}
                maxLength={ANNOUNCEMENT_LIMIT}
                value={draft}
                disabled={!!pending}
                placeholder="Write an announcement…"
                onChange={(e) => setDraft(e.target.value)}
              />
            </label>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <div className="actions">
              <button
                type="button"
                className="secondary"
                disabled={!!pending}
                onClick={close}
              >
                Cancel
              </button>
              <ActionButton
                type="submit"
                className="primary"
                pending={pending === 'announce'}
                disabled={busy || !draft.trim()}
              >
                Send announcement
              </ActionButton>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={dialog === 'recall'}
        onOpenChange={(next) => {
          if (!next) close();
        }}
      >
        <AlertDialogContent className="action-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>
              Call everyone to the Village Square?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Every house closes now and everyone inside returns to the Village
              Square. Invitations, knocks and held places end. The phase and its
              timer do not change. Houses stay closed until you open them again
              or Discovery ends.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={!!pending}>Cancel</AlertDialogCancel>
            <ActionButton
              className="danger"
              pending={pending === 'recall'}
              disabled={busy}
              onClick={async () => {
                const sent = await run(
                  { action: 'recallToSquare', transcript },
                  'recall',
                );
                if (sent === null) return;
                setDialog('');
                setDone(sent);
              }}
            >
              Call everyone
            </ActionButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog
        open={dialog === 'chat'}
        onOpenChange={(next) => {
          if (!next) close();
        }}
      >
        <DialogContent className="action-dialog">
          <DialogHeader>
            <DialogTitle>Players’ chat</DialogTitle>
            <DialogDescription>
              A restricted player reads the Village Square and houses and cannot
              write in them for the rest of this game. They can still message
              you, vote and make their night choices. Only you and that player
              are told.
            </DialogDescription>
          </DialogHeader>
          {rows.length ? (
            <ul className="house-occupants" aria-label="Players">
              {rows.map((p) => (
                <li key={p.id}>
                  <span className="house-person">
                    {p.name}
                    {p.restricted && <small> Chat restricted</small>}
                  </span>
                  <ActionButton
                    className="row-action"
                    pending={pending === 'chat:' + p.id}
                    disabled={busy || (lobby && !p.restricted)}
                    aria-describedby={
                      lobby && !p.restricted ? lobbyReason : undefined
                    }
                    aria-label={
                      p.restricted
                        ? `Lift the chat restriction on ${p.name}`
                        : `Restrict ${p.name}’s chat`
                    }
                    onClick={() => void setChat(p.id, !p.restricted)}
                  >
                    {p.restricted ? 'Lift' : 'Restrict chat'}
                  </ActionButton>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No players are at the table.</p>
          )}
          {lobby && rows.length > 0 && (
            <p id={lobbyReason} className="option-reason">
              {RESTRICT_IN_GAME}
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="actions">
            <button type="button" className="secondary" onClick={close}>
              Done
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
