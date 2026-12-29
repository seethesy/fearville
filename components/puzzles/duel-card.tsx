'use client';
import { useCallback, useEffect, useState } from 'react';
import { Check, Swords, UserPlus, Users } from 'lucide-react';
import { ActionLabel, type ActionState } from '@/components/action-label';
import AppLink from '@/components/app-link';
import { LoadingList } from '@/components/loading';
import { PlayerAvatar } from '@/components/player-avatar';
import { act, readRivals, type Rival } from './challenge-api';

/** More friends than this are also found by name. */
const FIND_FROM = 8;

/** The player's friends, read when the card opens and again on `retry`. */
function useRivals(attempt: string) {
  const [rivals, setRivals] = useState<Rival[]>();
  const [failed, setFailed] = useState(false);
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    let live = true;
    readRivals(attempt).then(
      (found) => live && setRivals(found),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [attempt, asked]);
  const retry = () => {
    setFailed(false);
    setAsked(asked + 1);
  };
  const mark = useCallback(
    (id: string) =>
      setRivals((all) =>
        all?.map((one) => (one.id === id ? { ...one, challenged: true } : one)),
      ),
    [],
  );
  return { rivals, failed, retry, mark };
}

/**
 * The challenge popup: the player and the chosen friend face to face over the
 * score to beat, the friends to choose from, and the button that sends it. The
 * server takes a friend once for one board, so sending again after a lost
 * answer sends nothing twice.
 */
export function DuelCard({
  me,
  attempt,
  puzzle,
  total,
}: {
  me: { id: string; avatar?: string; backdrop: string | undefined };
  attempt: string;
  puzzle: string;
  total: number;
}) {
  const { rivals, failed, retry, mark } = useRivals(attempt);
  const [chosen, setChosen] = useState<string>();
  const [step, setStep] = useState<ActionState>('idle');
  const [error, setError] = useState('');
  const rival = rivals?.find(({ id }) => id === chosen);
  const choose = (id: string) => {
    if (step === 'sending') return;
    setChosen(id === chosen ? undefined : id);
    setStep('idle');
    setError('');
  };
  async function send() {
    if (!rival || step !== 'idle') return;
    setStep('sending');
    setError('');
    try {
      await act({ action: 'send', attempt, friends: [rival.id] });
      mark(rival.id);
      setStep('done');
    } catch (e) {
      setStep('idle');
      setError((e as Error).message);
    }
  }
  const sent = rival && step === 'done';
  return (
    <>
      <div className="duel-body">
        <div className="duel-faces">
          <div>
            <PlayerAvatar {...me} />
            <b>You</b>
          </div>
          <span className="duel-vs">VS</span>
          <div>
            {rival ? (
              <PlayerAvatar
                key={rival.id}
                id={rival.id}
                avatar={rival.avatar}
                backdrop={rival.backdrop}
              />
            ) : (
              <span className="duel-nobody">
                <Users size={34} aria-hidden="true" />
              </span>
            )}
            <b>
              {rival?.name ??
                (rivals?.length === 0 ? 'Nobody yet' : 'Pick a friend')}
            </b>
          </div>
        </div>
        <div className="duel-stake">
          <p>{puzzle}</p>
          <p className="duel-score figure">
            <span className="sr-only">Score to beat </span>
            {total.toLocaleString('en-US')}
          </p>
          <div className="duel-said">
            {/* Said aloud: who is chosen, and that the challenge went. */}
            <output className={sent ? 'duel-sent' : 'sr-only'}>
              {sent ? (
                <>
                  <Check size={18} aria-hidden="true" /> Challenge sent to{' '}
                  {rival.name}
                </>
              ) : (
                rival && `${rival.name} chosen`
              )}
            </output>
            {error && (
              <p className="error" role="alert">
                Not sent to {rival?.name}. {error}
              </p>
            )}
          </div>
        </div>
        {rivals ? (
          <Rivals
            rivals={rivals}
            chosen={sent ? undefined : chosen}
            onChoose={choose}
          />
        ) : failed ? (
          <p className="duel-empty error" role="alert">
            Could not load your friends.
          </p>
        ) : (
          <LoadingList />
        )}
      </div>
      <div className="duel-foot">
        {failed ? (
          <button type="button" className="secondary" onClick={retry}>
            Try again
          </button>
        ) : rivals?.length === 0 ? (
          <AppLink className="primary" href="/friends">
            <UserPlus size={22} aria-hidden="true" /> Add a friend
          </AppLink>
        ) : (
          // It keeps the focus while it sends, so it is never `disabled`.
          <button
            type="button"
            className={`primary ${step === 'idle' ? '' : 'action-pending'}`}
            aria-disabled={!rival || step !== 'idle'}
            onClick={() => void send()}
          >
            <ActionLabel state={step} done="Challenge sent">
              <Swords size={22} aria-hidden="true" />
              Send challenge
            </ActionLabel>
          </button>
        )}
      </div>
    </>
  );
}

/** The friends to choose from, by picture; many can be found by name. */
function Rivals({
  rivals,
  chosen,
  onChoose,
}: {
  rivals: Rival[];
  chosen?: string;
  onChoose: (id: string) => void;
}) {
  const [name, setName] = useState('');
  if (!rivals.length)
    return <p className="duel-empty">Add a friend to challenge.</p>;
  const wanted = name.trim().toLocaleLowerCase();
  const shown = rivals.filter(
    (friend) =>
      friend.name.toLocaleLowerCase().includes(wanted) ||
      friend.handle?.toLocaleLowerCase().includes(wanted.replace(/^@/, '')),
  );
  return (
    <>
      {rivals.length > FIND_FROM && (
        <label className="field duel-find">
          <span className="sr-only">Find a friend by name</span>
          <input
            type="search"
            placeholder="Find a friend"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
      )}
      <fieldset className="duel-friends">
        <legend className="sr-only">Friends</legend>
        {shown.map(({ id, name, avatar, backdrop, challenged }) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === chosen}
            disabled={challenged}
            onClick={() => onChoose(id)}
          >
            <PlayerAvatar id={id} avatar={avatar} backdrop={backdrop} />
            {id === chosen && (
              <span className="duel-tick">
                <Check size={15} strokeWidth={3.4} aria-hidden="true" />
              </span>
            )}
            <span className="duel-name">{name}</span>
            {challenged && <small>Challenged</small>}
          </button>
        ))}
        {!shown.length && <p>No friend by that name.</p>}
      </fieldset>
    </>
  );
}
