'use client';
/* oxlint-disable next/no-img-element -- Local supplied logo. */
import { UiText, useText } from '@/components/ui-text';
import AppLink from '@/components/app-link';
import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bot,
  ChevronRight,
  FlaskConical,
  Puzzle,
  WandSparkles,
} from 'lucide-react';
import { AccountPanel } from '@/components/account-panel';
import { goTo } from '@/lib/page-change';
import { waitingSave } from '@/components/puzzles/device';
import { useAccount, accountAction } from '@/components/hub/account-context';
import { Brand, HubShell } from '@/components/hub/shell';
import { Scene } from '@/components/scene';
import { useSwitch } from '@/components/remote-switches';
import { ActionLabel } from '@/components/action-label';
import { useDone } from '@/hooks/use-tap';
import { goFromHere } from '@/lib/page-change';
import { playSound } from '@/components/hub/sound';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { AiTableFacts, type AiTableNotice } from '@/components/ai-table-facts';

function inviteCode() {
  const join =
    new URLSearchParams(window.location.search).get('join')?.toUpperCase() ??
    '';
  return /^(?:[0-9]{6}|[A-Z]{6})$/.test(join) ? join : '';
}

function subscribeInvite(changed: () => void) {
  window.addEventListener('popstate', changed);
  return () => window.removeEventListener('popstate', changed);
}

/** The table this device is seated at, from `/api/session`. */
type SeatedTable = {
  code: string;
  host: boolean;
  observer?: boolean;
  name: string;
  hostName?: string;
  phase: string;
};

/** Where an error shows: beside the action that failed. */
type ErrorPlace = 'join' | 'run' | 'tables';

export default function Home() {
  const text = useText();
  const { state, error: accountError } = useAccount();
  const [signIn, setSignIn] = useState(false);
  const [name, setName] = useState('');
  const sharedCode = useSyncExternalStore(
    subscribeInvite,
    inviteCode,
    () => '',
  );
  const [enteredCode, setCode] = useState<string>();
  const code = enteredCode ?? sharedCode;
  const [busy, setBusy] = useState(false),
    [joining, setJoining] = useState(false),
    [error, setError] = useState(''),
    [errorAt, setErrorAt] = useState<ErrorPlace>('join');
  const [joined, finishJoin] = useDone();
  const [session, setSession] = useState<SeatedTable | null>(null);
  // The Storyteller's choice for the table they are about to create.
  const [onlinePlay, setOnlinePlay] = useState(false);
  const onlineOffered = useSwitch('online');
  const aiOffered = useSwitch('ai');
  // What a table the AI Storyteller runs says of itself before a seat is
  // taken at it. Open while the person decides whether to join.
  const [aiNotice, setAiNotice] = useState<AiTableNotice | null>(null);
  useEffect(() => {
    const load = () => {
      void fetch('/api/session', { cache: 'no-store' })
        .then(async (r) => {
          if (r.ok) setSession((await r.json()) as SeatedTable);
          // No seat, or its table was closed.
          else if (r.status < 500) setSession(null);
        })
        .catch(() => {});
    };
    load();
    window.addEventListener('pageshow', load);
    const timer = setTimeout(() => {
      const reason = new URLSearchParams(location.search).get('error');
      if (reason) setError(reason);
    }, 0);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pageshow', load);
    };
  }, []);
  function fail(place: ErrorPlace, e: unknown, fallback: string) {
    setErrorAt(place);
    setError(e instanceof Error ? e.message : fallback);
    setBusy(false);
    setJoining(false);
  }
  async function enter(
    action: 'join' | 'create' | 'createSandbox',
    storyteller?: 'ai',
  ) {
    const go = goFromHere();
    setBusy(true);
    setJoining(action === 'join');
    setError('');
    try {
      const r = await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          name,
          code,
          ...(storyteller ? { storyteller } : {}),
          ...(action === 'create' && onlinePlay && onlineOffered
            ? { online: true }
            : {}),
        }),
      });
      const d = (await r.json()) as { error?: string; notice?: AiTableNotice };
      // The table says what it is first. Nothing was joined yet.
      if (action === 'join' && !storyteller && d.notice?.storyteller === 'ai') {
        setAiNotice(d.notice);
        setBusy(false);
        setJoining(false);
        return;
      }
      if (!r.ok) throw Error(d.error || 'Could not connect.');
      setAiNotice(null);
      if (action === 'join') {
        playSound('seat.claim');
        await finishJoin();
      }
      go('/table');
    } catch (e) {
      fail(action === 'join' ? 'join' : 'run', e, 'Connection failed.');
    }
  }
  async function resume(seat: string) {
    const go = goFromHere();
    setBusy(true);
    setError('');
    try {
      await accountAction({ action: 'resume', seat });
      go('/table');
    } catch (e) {
      fail('tables', e, 'Could not resume.');
    }
  }
  const signedIn = !!state?.account;
  // Signed in to save a puzzle: back to the Puzzle Room, which saves it.
  useEffect(() => {
    if (signedIn && waitingSave()) goTo('/puzzles?tab=saved');
  }, [signedIn]);
  // Guests give a code and a name; accounts join under their profile name,
  // with the code and Join on one row. Go on a guest's code field moves on
  // to the name.
  const codeField = (
    <input
      id="join-code"
      className="code-input"
      value={code}
      onChange={(e) => {
        setCode(e.target.value.replace(/[^a-z0-9]/gi, '').toUpperCase());
        setError('');
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || signedIn || name.trim()) return;
        e.preventDefault();
        e.currentTarget.form
          ?.querySelector<HTMLInputElement>('input[name="name"]')
          ?.focus();
      }}
      placeholder="000000"
      maxLength={6}
      minLength={6}
      inputMode="numeric"
      enterKeyHint={signedIn ? 'go' : 'next'}
      autoComplete="off"
      required
    />
  );
  const joinButton = (
    <button
      className={signedIn ? 'primary' : 'primary full'}
      disabled={busy || code.length !== 6 || (!signedIn && !name.trim())}
    >
      <ActionLabel
        state={joined ? 'done' : joining ? 'sending' : 'idle'}
        sending="Joining…"
        done="Joined"
      >
        Join game
        <ArrowRight size={18} />
      </ActionLabel>
    </button>
  );
  const join = (
    <form
      className="join-form"
      onSubmit={(e) => {
        e.preventDefault();
        void enter('join');
      }}
    >
      <div className="field">
        <label htmlFor="join-code">
          <UiText id="lobby.code" />
        </label>
        {signedIn ? (
          <div className="join-row">
            {codeField}
            {joinButton}
          </div>
        ) : (
          codeField
        )}
      </div>
      {!signedIn && (
        <label className="field">
          <UiText id="lobby.name" />
          <input
            name="name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError('');
            }}
            maxLength={32}
            placeholder="What should we call you?"
            enterKeyHint="go"
            autoComplete="off"
            required
          />
        </label>
      )}
      {!signedIn && joinButton}
      <p className="hint">
        <UiText id="lobby.codeHint" />
      </p>
    </form>
  );
  // The table this device is seated at, while it is open and not over: a
  // closed table answers no seat, and an ended one is left out.
  const running = session && session.phase !== 'ended' ? session : null;
  const saved = running && (
    <section className="resume-banner" aria-label="Your table">
      <div>
        <strong>
          {running.host
            ? 'Your table'
            : running.hostName
              ? running.hostName + '’s table'
              : 'Table ' + running.code}
        </strong>
        <small>
          {running.phase === 'lobby' ? 'Lobby' : 'Game in progress'} ·{' '}
          {running.observer
            ? 'Observer'
            : running.host
              ? 'Storyteller'
              : 'Player'}{' '}
          · {running.code}
        </small>
      </div>
      <AppLink className="primary" href="/table">
        {running.phase === 'lobby' ? 'Rejoin lobby' : 'Return to game'}
        <ArrowRight size={16} />
      </AppLink>
    </section>
  );
  const status = (place: ErrorPlace) =>
    errorAt === place &&
    (error || accountError) && (
      <p className="error" role="alert">
        {error || accountError}
      </p>
    );
  const aiDialog = (
    <Dialog
      open={!!aiNotice}
      onOpenChange={(open) => {
        if (!open) setAiNotice(null);
      }}
    >
      <DialogContent className="ai-table-dialog">
        <DialogHeader>
          <DialogTitle>The AI Storyteller runs this table</DialogTitle>
        </DialogHeader>
        {aiNotice && <AiTableFacts notice={aiNotice} />}
        {status('join')}
        <div className="actions">
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={() => void enter('join', 'ai')}
          >
            <ActionLabel
              state={joined ? 'done' : joining ? 'sending' : 'idle'}
              sending="Joining…"
              done="Joined"
            >
              Join this table
            </ActionLabel>
          </button>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => setAiNotice(null)}
          >
            Not now
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
  if (!state && !accountError)
    return (
      <div className="hub hub-loading">
        <Brand />
        <output>Opening the gates…</output>
      </div>
    );
  if (signedIn)
    return (
      <HubShell active="Play" title={text('nav.play')}>
        {saved}
        <div className="play-layout">
          <section className="panel frame-gold" aria-labelledby="join-title">
            <h2 id="join-title">Join a game</h2>
            {join}
            {status('join')}
          </section>
          <section className="panel home-actions" aria-labelledby="run-title">
            <h2 id="run-title">Run a table</h2>
            <button
              type="button"
              className="home-action"
              disabled={busy}
              onClick={() => void enter('create')}
            >
              <WandSparkles size={20} aria-hidden="true" />
              <span>
                <strong>
                  <UiText id="home.create" />
                </strong>
                <small>Storytell a private table</small>
              </span>
              <ChevronRight size={20} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="home-action"
              disabled={busy}
              onClick={() => void enter('createSandbox')}
            >
              <FlaskConical size={20} aria-hidden="true" />
              <span>
                <strong>
                  <UiText id="home.sandbox" />
                </strong>
                <small>Play every seat yourself</small>
              </span>
              <ChevronRight size={20} aria-hidden="true" />
            </button>
            {aiOffered && (
              <button
                type="button"
                className="home-action"
                disabled={busy}
                onClick={() => void enter('create', 'ai')}
              >
                <Bot size={20} aria-hidden="true" />
                <span>
                  <strong>Play with the AI Storyteller</strong>
                  <small>You play too · exactly 8 players · casual</small>
                </span>
                <ChevronRight size={20} aria-hidden="true" />
              </button>
            )}
            {onlineOffered && (
              <label className="check-setting online-play-setting">
                <input
                  type="checkbox"
                  checked={onlinePlay}
                  disabled={busy}
                  onChange={(event) => setOnlinePlay(event.target.checked)}
                />
                <span>
                  Online Play
                  <small>
                    For a table that meets remotely. Turn this on, then Host a
                    game
                    {aiOffered ? ' or Play with the AI Storyteller' : ''}: the
                    table gets the Village Square, a text chat for everyone at
                    it.
                  </small>
                </span>
              </label>
            )}
            {status('run')}
          </section>
        </div>
        <section className="panel section-gap" aria-labelledby="tables-title">
          <h2 id="tables-title">Your tables</h2>
          {state.seats.length ? (
            state.seats.map((seat) => (
              <div className="saved-game" key={seat.id}>
                <div>
                  <strong>{seat.code}</strong>
                  <small>
                    {seat.host ? 'Storyteller' : seat.hostName + '’s table'} ·{' '}
                    {seat.phase}
                  </small>
                </div>
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => void resume(seat.id)}
                >
                  Rejoin
                </button>
              </div>
            ))
          ) : (
            <p className="muted">
              Your lobbies appear here after you create or join one.
            </p>
          )}
          {status('tables')}
        </section>
        {aiDialog}
      </HubShell>
    );
  // The guest home is one screen: join first, then the other ways in.
  return (
    <div className="hub public-home">
      <Scene place="gate" />
      <AppLink className="skip-link" href="#main-content">
        Skip to content
      </AppLink>
      <header className="public-header">
        <Brand />
        <button
          type="button"
          className="secondary"
          aria-haspopup="dialog"
          onClick={() => setSignIn(true)}
        >
          Sign in
        </button>
      </header>
      <main id="main-content" className="entry-grid">
        <div className="entry-intro">
          <img src="/fearville-logo.webp" alt="" width="112" height="112" />
          <p>A social deduction game you play in person, one phone each.</p>
        </div>
        <div className="entry-column">
          {saved}
          <section className="panel entry-panel" aria-labelledby="join-title">
            <h1 id="join-title">Join a game</h1>
            {join}
            {status('join')}
          </section>
          <section className="panel home-actions" aria-label="More ways in">
            <button
              type="button"
              className="home-action"
              aria-haspopup="dialog"
              onClick={() => setSignIn(true)}
            >
              <WandSparkles size={20} aria-hidden="true" />
              <span>
                <strong>
                  <UiText id="home.create" />
                </strong>
                <small>Sign in to run your own table</small>
              </span>
              <ChevronRight size={20} aria-hidden="true" />
            </button>
            <AppLink className="home-action" href="/puzzles">
              <Puzzle size={20} aria-hidden="true" />
              <span>
                <strong>
                  <UiText id="home.puzzles" />
                </strong>
                <small>
                  <UiText id="home.puzzlesHint" />
                </small>
              </span>
              <ChevronRight size={20} aria-hidden="true" />
            </AppLink>
            <AppLink className="home-action" href="/rules">
              <BookOpen size={20} aria-hidden="true" />
              <span>
                <strong>How to play</strong>
                <small>The game in two minutes</small>
              </span>
              <ChevronRight size={20} aria-hidden="true" />
            </AppLink>
          </section>
        </div>
      </main>
      <footer className="shell-footer">
        <AppLink href="/privacy">Privacy</AppLink>
        <AppLink href="/terms">Terms</AppLink>
      </footer>
      {aiDialog}
      <Dialog open={signIn} onOpenChange={setSignIn}>
        <DialogContent className="signin-dialog">
          <DialogHeader>
            <DialogTitle>Sign in</DialogTitle>
          </DialogHeader>
          <AccountPanel compact />
        </DialogContent>
      </Dialog>
    </div>
  );
}
