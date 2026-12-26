'use client';
import { useEffect, useState } from 'react';
import { BookOpen, Puzzle } from 'lucide-react';
import AppLink from '@/components/app-link';
import { useAccount } from '@/components/hub/account-context';
import { Play } from '@/components/hub/play/play';
import { waitingResult, waitingSave } from '@/components/puzzles/device';
import { Brand, HubShell } from '@/components/hub/shell';
import { Scene } from '@/components/scene';
import { UiText, useText } from '@/components/ui-text';
import { goTo } from '@/lib/page-change';

export default function Home() {
  const text = useText();
  const { state, error } = useAccount();
  const [signIn, setSignIn] = useState(false);
  const signedIn = !!state?.account;
  // Signed in to save a puzzle: back to the Puzzle Room, which saves it.
  useEffect(() => {
    if (!signedIn) return;
    const back = waitingResult();
    if (back) goTo('/puzzles' + back.search);
    else if (waitingSave()) goTo('/puzzles?tab=saved');
  }, [signedIn]);
  const play = <Play signIn={signIn} onSignIn={setSignIn} />;
  if (!state && !error)
    return (
      <div className="hub hub-loading">
        <Brand />
        <output>Opening the gates…</output>
      </div>
    );
  if (state?.account)
    return (
      <HubShell active="Play" className="play-shell">
        <h1 className="sr-only">{text('nav.play')}</h1>
        {play}
      </HubShell>
    );
  // A guest's page has no navigation: the same gate, a way to sign in and
  // the two places that need no account.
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
      <main id="main-content">
        <h1 className="sr-only">{text('nav.play')}</h1>
        {play}
        <nav className="play-elsewhere" aria-label="More to do">
          <AppLink className="secondary" href="/puzzles">
            <Puzzle size={18} aria-hidden="true" />
            <UiText id="home.puzzles" />
          </AppLink>
          <AppLink className="secondary" href="/rules">
            <BookOpen size={18} aria-hidden="true" />
            How to play
          </AppLink>
        </nav>
        <p className="play-about">
          A social deduction game you play in person, one phone each.
        </p>
      </main>
      <footer className="shell-footer play-footer">
        <AppLink href="/privacy">Privacy</AppLink>
        <AppLink href="/terms">Terms</AppLink>
      </footer>
    </div>
  );
}
