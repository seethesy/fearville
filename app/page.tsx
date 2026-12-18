'use client';
/* oxlint-disable next/no-img-element -- Local supplied logo, shared with favicon. */
import { UiText, useText } from '@/components/ui-text';
import AppLink from '@/components/app-link';
import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  ArrowRight,
  ChevronRight,
  Ghost,
  Users,
  Moon,
  Swords,
  WandSparkles,
  BookOpen,
  Puzzle,
} from 'lucide-react';
import { AccountPanel } from '@/components/account-panel';
import { useAccount, accountAction } from '@/components/hub/account-context';
import { Brand, HubShell } from '@/components/hub/shell';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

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

export default function Home() {
  const text = useText();
  const { state, error: accountError } = useAccount();
  const [custom, setCustom] = useState(false),
    [signIn, setSignIn] = useState(false);
  const [name, setName] = useState('');
  const sharedCode = useSyncExternalStore(
    subscribeInvite,
    inviteCode,
    () => '',
  );
  const [enteredCode, setCode] = useState<string>();
  const code = enteredCode ?? sharedCode;
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [session, setSession] = useState<{
    code: string;
    phase: string;
  } | null>(null);
  useEffect(() => {
    const load = () => {
      void fetch('/api/session', { cache: 'no-store' })
        .then(async (r) => {
          if (r.ok) setSession(await r.json());
          else if (r.status === 401) setSession(null);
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
  async function enter(action: string) {
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          name,
          code,
        }),
      });
      const d = (await r.json()) as { error?: string };
      if (!r.ok) throw Error(d.error || 'Could not connect.');
      location.assign('/table');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Connection failed.');
      setBusy(false);
    }
  }
  const signedIn = !!state?.account;
  // Guests give a code and a name; accounts join under their profile name.
  // Go on the code field moves a guest on to the name.
  const join = (
    <form
      className="join-form"
      onSubmit={(e) => {
        e.preventDefault();
        void enter('join');
      }}
    >
      <label className="field">
        <UiText id="lobby.code" />
        <input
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
      </label>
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
      <button
        className="primary full"
        disabled={busy || code.length !== 6 || (!signedIn && !name.trim())}
      >
        {busy ? 'Joining…' : 'Join game'}
        <ArrowRight size={18} />
      </button>
      <p className="hint">
        <UiText id="lobby.codeHint" />
      </p>
    </form>
  );
  const saved = session && (
    <div className="resume-banner">
      <div>
        <strong>Your table is waiting</strong>
        <small>
          {session.phase === 'lobby' ? 'Lobby' : 'Game in progress'}
        </small>
      </div>
      <AppLink className="primary" href="/table">
        {session.phase === 'lobby' ? 'Rejoin lobby' : 'Return to game'}
        <ArrowRight size={16} />
      </AppLink>
    </div>
  );
  const status = (
    <>
      {(error || accountError) && (
        <p className="error" role="alert">
          {error || accountError}
        </p>
      )}
    </>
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
      <HubShell active="Play" title={text('home.choose')}>
        {saved}
        <div className="play-layout">
          <section className="panel play-card">
            <div className="mode-stack">
              {[
                { name: 'Standard', Icon: PlayIcon },
                { name: 'Quickplay', Icon: Swords },
                { name: 'Rated', Icon: Users },
              ].map(({ name: mode, Icon }) => (
                <button className="mode-button" key={mode} disabled>
                  <Icon size={24} />
                  <span>{mode}</span>
                  <small>
                    <UiText id="home.soon" />
                  </small>
                </button>
              ))}
              <button
                className="mode-button mode-custom"
                aria-expanded={custom}
                onClick={() => setCustom(!custom)}
              >
                <WandSparkles size={24} />
                <span>
                  <UiText id="home.custom" />
                </span>
                <ArrowRight size={20} />
              </button>
              <AppLink
                className="mode-button mode-custom mode-link"
                href="/puzzles"
              >
                <Puzzle size={24} aria-hidden="true" />
                <span>
                  <UiText id="home.puzzles" />
                  <small>
                    <UiText id="home.puzzlesHint" />
                  </small>
                </span>
                <ArrowRight size={20} aria-hidden="true" />
              </AppLink>
            </div>
            {custom && (
              <div className="custom-options">
                <p>Storytell a private game or practice in the sandbox.</p>
                <button
                  className="primary full"
                  disabled={busy}
                  onClick={() => void enter('create')}
                >
                  <UiText id="home.create" />
                </button>
                <button
                  className="secondary full"
                  disabled={busy}
                  onClick={() => void enter('createSandbox')}
                >
                  <UiText id="home.sandbox" />
                </button>
                <p className="hint">
                  Sandbox includes practice players and no timers.
                </p>
              </div>
            )}
            <div className="join-below">
              <h2>Have a code? Join below!</h2>
              {join}
            </div>
            {status}
          </section>
          <aside className="play-aside">
            <section className="panel">
              <Moon className="accent-icon" size={30} />
              <h2>A familiar face.</h2>
              <p className="muted">
                You will join as{' '}
                <strong>
                  {state.profile?.lobbyName || state.account?.name}
                </strong>
                , with your saved avatar and death animation.
              </p>
              <AppLink href="/account" className="quiet-link">
                Edit your profile →
              </AppLink>
            </section>
            <section className="panel">
              <h2>Saved lobbies</h2>
              {state.seats.length ? (
                state.seats.map((seat) => (
                  <div className="saved-game" key={seat.id}>
                    <div>
                      <strong>{seat.code}</strong>
                      <small>
                        {seat.host ? 'Storyteller' : seat.hostName + '’s table'}{' '}
                        · {seat.phase}
                      </small>
                    </div>
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await accountAction({
                            action: 'resume',
                            seat: seat.id,
                          });
                          location.assign('/table');
                        } catch (e) {
                          setError(
                            e instanceof Error
                              ? e.message
                              : 'Could not resume.',
                          );
                          setBusy(false);
                        }
                      }}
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
            </section>
            <AppLink className="learn-link" href="/rules">
              <BookOpen size={20} /> Brush up on the rules{' '}
              <ArrowRight size={16} />
            </AppLink>
          </aside>
        </div>
      </HubShell>
    );
  // The guest home is one screen: join first, then the other ways in.
  return (
    <div className="hub public-home">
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
          <img src="/fearville-logo.png" alt="" width="112" height="112" />
          <p>A social deduction game you play in person, one phone each.</p>
        </div>
        <div className="entry-column">
          {saved}
          <section className="panel entry-panel" aria-labelledby="join-title">
            <h1 id="join-title">Join a game</h1>
            {join}
            {status}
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
                <strong>Host a game</strong>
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
function PlayIcon({ size }: { size: number }) {
  return <Ghost size={size} />;
}
