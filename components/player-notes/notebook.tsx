'use client';
// The player's Notes tab: three tabs (Players, Roles, My notes) over one
// private notebook that saves to the server and to this device.
import { useTableActions } from '@/hooks/use-table-actions';
import { useCallback, useEffect, useRef, useState } from 'react';
import { scriptRoles } from '@/lib/game/types';
import type { Notebook } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import { editFits, emptyNotebook, NOTES_TEXT_LIMIT } from '@/lib/game/notebook';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { RoleIcon } from '@/components/role-icon';
import { NotesPlayers } from './players.tsx';
import { announceNotes, asNotebook, notesKey } from './store.ts';

const colors = ['red', 'yellow', 'green'];
const labels = ['Ruled out', 'Possible', 'In play'];
const TABS = ['players', 'roles', 'text'] as const;
type NotesTab = (typeof TABS)[number];

export function PlayerNotes({ game }: { game: GameView }) {
  const storageKey = notesKey(game);
  const actionFetch = useTableActions();
  const [notes, setNotes] = useState<Notebook>(game.notebook ?? emptyNotebook);
  const [initialNotebook] = useState(game.notebook);
  const [ready, setReady] = useState(false);
  // A save the server refused (with Retry), and a problem on this device.
  const [saveError, setSaveError] = useState('');
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState<NotesTab>('players');
  const queued = useRef(Promise.resolve());
  const pending = useRef<Notebook | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // `leaving` marks the save made as the page is hidden or goes away: it is
  // posted with `keepalive`, which outlives the page, where a save over the
  // table connection would be lost with it.
  const save = useCallback(
    (next: Notebook, leaving = false) => {
      queued.current = queued.current.then(async () => {
        try {
          const r = await actionFetch('/api/game', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            ...(leaving ? { keepalive: true } : {}),
            body: JSON.stringify({
              action: 'saveNotebook',
              started: game.gameStartedAt,
              notebook: next,
              ...(game.sandboxHost ? { pov: game.me } : {}),
            }),
          });
          const data = (await r.json()) as { error?: string };
          if (!r.ok) throw Error(data.error || 'Notes could not sync.');
          if (pending.current === next) {
            pending.current = null;
            try {
              localStorage.removeItem(storageKey + ':pending');
            } catch {
              /* Server save succeeded. */
            }
          }
          setSaveError('');
        } catch (e) {
          setSaveError(
            e instanceof Error
              ? e.message
              : 'Notes could not sync. Your device copy is saved.',
          );
        }
      });
    },
    [game.gameStartedAt, game.me, game.sandboxHost, storageKey, actionFetch],
  );
  useEffect(() => {
    function flush(leaving: boolean) {
      if (timer.current) clearTimeout(timer.current);
      if (pending.current) save(pending.current, leaving);
    }
    const leave = () => flush(true);
    function hidden() {
      if (document.visibilityState === 'hidden') flush(true);
    }
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', leave);
      document.removeEventListener('visibilitychange', hidden);
      // Closing Notes keeps the page and its connection.
      flush(false);
    };
  }, [save]);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        // The tab last opened in this game, on this device.
        const last = localStorage.getItem(storageKey + ':tab');
        if (TABS.includes(last as NotesTab)) setTab(last as NotesTab);
      } catch {
        /* Remembering the tab is optional. */
      }
      try {
        const raw = localStorage.getItem(storageKey);
        if (
          raw &&
          (!initialNotebook || localStorage.getItem(storageKey + ':pending'))
        ) {
          const saved = asNotebook(JSON.parse(raw));
          if (saved) {
            setNotes(saved);
            pending.current = saved;
            save(saved);
          }
        }
      } catch {
        setNotice('Saved notes could not be loaded on this device.');
      }
      setReady(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [storageKey, initialNotebook, save]);
  function update(next: Notebook) {
    if (!editFits(notes, next)) {
      setNotice('Your notes are full. Shorten some notes to add more.');
      return;
    }
    setNotes(next);
    announceNotes(storageKey, next);
    pending.current = next;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => save(next), 400);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      localStorage.setItem(storageKey + ':pending', 'yes');
      setNotice('');
    } catch {
      setNotice(
        'Notes cannot be saved on this device. Keep this page open to retain them.',
      );
    }
  }
  function choose(value: unknown) {
    const next = TABS.find((t) => t === value) ?? 'players';
    setTab(next);
    try {
      localStorage.setItem(storageKey + ':tab', next);
    } catch {
      /* Remembering the tab is optional. */
    }
  }
  const roles = scriptRoles(game.script);
  return (
    <div className="player-notebook">
      {(saveError || notice) && (
        <div className="notes-error">
          {saveError && (
            <p role="alert" className="error">
              {saveError}
            </p>
          )}
          {notice && (
            <p role="alert" className="error">
              {notice}
            </p>
          )}
          {saveError && (
            <button className="secondary" onClick={() => save(notes)}>
              Retry saving notes
            </button>
          )}
        </div>
      )}
      <Tabs value={tab} onValueChange={choose} className="notes-tabs">
        <TabsList aria-label="Notes" className="notes-tab-list">
          <TabsTrigger value="players">Players</TabsTrigger>
          <TabsTrigger value="roles">Roles</TabsTrigger>
          <TabsTrigger value="text">My notes</TabsTrigger>
        </TabsList>
        <TabsContent value="players">
          <NotesPlayers
            game={game}
            notes={notes}
            ready={ready}
            update={update}
          />
        </TabsContent>
        <TabsContent value="roles" className="panel notes-roles">
          <h2 className="sr-only">Roles</h2>
          <p>
            Tap to cycle: red (ruled out), yellow (possible), green (in play).
            All roles start as possible.
          </p>
          {(
            [
              ['townsfolk', 'Villagers'],
              ['outsider', 'Fools'],
              ['traveler', 'Travelers'],
              ['minion', 'Haunts'],
              ['demon', 'Horrors'],
            ] as const
          ).map(
            ([team, label]) =>
              roles.some((r) => r.team === team) && (
                <section key={team}>
                  <h3>{label}</h3>
                  <div className="role-pick-grid">
                    {roles
                      .filter((r) => r.team === team)
                      .map((r) => {
                        const status = notes.roles[r.id] ?? 1;
                        return (
                          <button
                            type="button"
                            disabled={!ready}
                            key={r.id}
                            className={`role-pick note-role note-${colors[status]}`}
                            aria-label={`${r.name}: ${labels[status]}. Change status`}
                            onClick={() =>
                              update({
                                ...notes,
                                roles: {
                                  ...notes.roles,
                                  [r.id]: (status + 1) % 3,
                                },
                              })
                            }
                          >
                            <RoleIcon role={r.id} tone="team" />
                            <strong>{r.name}</strong>
                            <small>{labels[status]}</small>
                          </button>
                        );
                      })}
                  </div>
                </section>
              ),
          )}
        </TabsContent>
        <TabsContent value="text" className="panel">
          <label className="field">
            <span>Personal notes</span>
            <textarea
              disabled={!ready}
              rows={10}
              maxLength={NOTES_TEXT_LIMIT}
              value={notes.text}
              placeholder="Claims, clues, and questions…"
              onChange={(e) => update({ ...notes, text: e.target.value })}
            />
          </label>
        </TabsContent>
      </Tabs>
    </div>
  );
}
