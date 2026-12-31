'use client';
// A player's Game tab at night: Tonight first (their night choice, or a quiet
// frame while they wait), then the Night Rite row, or a way into the Puzzle
// Room for a player without a vigil. The vigil's puzzle opens on its own screen. Every player gets this layout whatever their role,
// so a glance at a screen does not show who acts tonight.
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { ArrowLeft, ChevronRight, Hourglass, Moon, Puzzle } from 'lucide-react';
import AppLink from '@/components/app-link';
import { NightRite } from '@/components/rite/night-rite';
import { Fuse, type ChoiceClock } from '@/components/night-choice/fuse';
import { ChoiceHead } from '@/components/night-choice/head';
import { PlayerAvatar } from '@/components/player-avatar';
import { NightRiteMark } from '@/components/table-marks/marks';
import {
  ReopenNightChoice,
  TableNightChoice,
} from '@/components/table-night-choice';
import { playSound } from '@/components/hub/sound';
import type { GameView } from '@/lib/game/view';
import { AiTablePause } from '@/components/ai-table-pause';
import {
  choiceAnswers,
  choiceClock,
  choiceRole,
  choiceSignature,
  chosenPlayers,
  sentTimeline,
  shownChoice,
  tonightState,
  type Prompt,
  type SentChoice,
} from './tonight.ts';
import { NightChoiceSent } from './ability-card.tsx';
import { useOwnCard } from './turned-card.ts';
import { useMoment, useReducedMotion } from '@/hooks/use-motion';
import { markLength } from '@/components/ability-mark';
import { MOTION } from '@/lib/motion';
import { role } from '@/lib/game/types';
import { useDeeperPage } from '@/hooks/use-page-motion';

type PlayerRite = Extract<NonNullable<GameView['rite']>, { host: false }>;

/** What this tab remembers of tonight's choice, so a reload after the view
 * drops it still shows the card's end state. The player's own choice only. */
type Remembered = {
  scope: string;
  prompt: Prompt;
  /** The choice this device sent, by round and task. */
  sent?: {
    key: string;
    choice: SentChoice;
    /** The server's copy when this device sent, by `choiceSignature`. */
    before?: string;
  };
};
const TONIGHT_KEY = 'fearville-tonight';

function recall(scope: string): Remembered | null {
  try {
    const raw = window.sessionStorage.getItem(TONIGHT_KEY);
    const stored = raw ? (JSON.parse(raw) as Remembered) : null;
    return stored?.scope === scope ? stored : null;
  } catch {
    return null;
  }
}

/** The Tonight card's state and the puzzle screen, kept while the player
 * moves between tabs and reset each night. */
export function useTonight(game: GameView, now: number) {
  const night = game.phase === 'night' && !game.host;
  const scope = `${game.code}:${game.me}:${game.gameStartedAt}:${game.night}`;
  const current = night ? game.nightChoice : null;
  const [last, setLast] = useState<Remembered | null>(() =>
    typeof window === 'undefined' ? null : recall(scope),
  );
  useEffect(() => {
    // Remember the choice after the view drops it, for the card's end state.
    if (current)
      // oxlint-disable-next-line react/react-compiler
      setLast((l) => ({
        scope,
        prompt: current,
        sent: l?.scope === scope ? l.sent : undefined,
      }));
  }, [scope, current]);
  useEffect(() => {
    if (!last) return;
    try {
      window.sessionStorage.setItem(TONIGHT_KEY, JSON.stringify(last));
    } catch {
      /* The card then forgets its end state on a reload. */
    }
  }, [last]);
  const [puzzle, setPuzzle] = useState('');
  // The sent choice the player reopened to change, by night, round and task.
  const [editing, setEditing] = useState('');
  const remembered = last?.scope === scope ? last : null;
  const prompt = current ?? remembered?.prompt ?? null;
  const sentKey = (p: Prompt) => `${scope}:${p.round}:${p.task}`;
  const local =
    prompt && remembered?.sent?.key === sentKey(prompt)
      ? remembered.sent
      : null;
  const state = night
    ? tonightState(current, remembered?.prompt ?? null, now, !!local)
    : ('quiet' as const);
  // The choice as sent: this device's until the server's copy catches up
  // (or the view stops carrying it), then the server's.
  const choice = shownChoice(prompt?.choice, local);
  const waiting = state === 'choosing' && !current?.choice;
  const shown =
    !!prompt &&
    !!choice &&
    (state === 'sent' || (state === 'choosing' && editing !== sentKey(prompt)));
  return {
    state,
    prompt,
    /** The sent choice the card shows in place of the picker, if any. */
    sent: shown ? choice : null,
    /** The event of this card's send, for its one-time animation. */
    sentMoment:
      shown && prompt && choice
        ? `ability:${sentKey(prompt)}:${choiceSignature(choice)}`
        : null,
    /** A choice is open and nothing has been sent yet. */
    waiting,
    /** Which choice that is, by night, round and task. */
    waitingFor: waiting && current ? sentKey(current) : null,
    /** Record that this device sent `choice` for `p`. */
    onSent: (p: Prompt, sent: SentChoice) => {
      setEditing('');
      setLast({
        scope,
        prompt: p,
        sent: {
          key: sentKey(p),
          choice: sent,
          before: p.choice ? choiceSignature(p.choice) : '',
        },
      });
    },
    /** Open the picker again to change a sent choice while it is open. */
    change: () => prompt && setEditing(sentKey(prompt)),
    puzzleOpen: night && puzzle === scope && !!playerRite(game),
    setPuzzleOpen: (open: boolean) => setPuzzle(open ? scope : ''),
  };
}
export type Tonight = ReturnType<typeof useTonight>;

/**
 * The sent card's moments on this device: the send plays once, when the
 * player's choice reaches this tab (never on a reload or a reconnect), and
 * a newly arrived answer rises in once. Under Reduce motion neither
 * plays.
 */
function useSentCard(game: GameView, tonight: Tonight) {
  const reduced = useReducedMotion();
  const [sending, endSend] = useMoment(tonight.sentMoment);
  const answers = tonight.prompt ? choiceAnswers(game, tonight.prompt) : [];
  const newest = tonight.sent ? (answers.at(-1)?.id ?? null) : null;
  const [answering, endAnswer] = useMoment(
    newest ? `ability-answer:${newest}` : null,
  );
  const playing = !!sending && sending === tonight.sentMoment && !reduced;
  const length = sentTimeline(
    tonight.sent ? chosenPlayers(tonight.sent).length : 0,
    markLength(tonight.prompt?.kind),
  ).end;
  const answerPlaying = !!answering && !reduced;
  useEffect(() => {
    if (!sending) return;
    const done = setTimeout(endSend, reduced ? 0 : length);
    return () => clearTimeout(done);
  }, [sending, reduced, endSend, length]);
  useEffect(() => {
    if (!answering) return;
    const done = setTimeout(endAnswer, reduced ? 0 : MOTION.expand * 2);
    return () => clearTimeout(done);
  }, [answering, reduced, endAnswer]);
  return { answers, playing, answerPlaying };
}

const playerRite = (game: GameView): PlayerRite | null =>
  game.rite && !game.rite.host ? game.rite : null;

/** Focus the Tonight card (which scrolls it into view) once it is shown. */
function showTonight(id: string) {
  requestAnimationFrame(() => document.getElementById(id)?.focus());
}

export function PlayerNight({
  game,
  tonight,
  now,
  refresh,
  hints,
  actions,
  flash = false,
}: {
  game: GameView;
  tonight: Tonight;
  /** Server time. */
  now: number;
  refresh: () => Promise<void>;
  hints: ReactNode;
  actions: ReactNode;
  /** A refused action: the card falters, as the Night Rite does. */
  flash?: boolean;
}) {
  const cardId = useId();
  const rite = playerRite(game);
  // The vigil's puzzle is a deeper page: it slides in, and Back slides the
  // night screen in again with focus on Open puzzle.
  const screen = useRef<HTMLDivElement>(null);
  useDeeperPage(tonight.puzzleOpen && !!rite, () => screen.current, {
    returnTo: () =>
      screen.current?.querySelector<HTMLElement>('.vigil-row button'),
  });
  const deadline = tonight.prompt?.deadline ?? null;
  const clock =
    tonight.state === 'choosing' && deadline !== null
      ? choiceClock(deadline, now, game.timerLength)
      : null;
  // The table's own night clock runs at the top of the page for everyone. A
  // window opened just for this choice has another end, shown in its frame.
  const shared = game.nightChoiceDeadline;
  const figures = deadline !== shared;
  const tableClock =
    shared !== null && shared > now
      ? choiceClock(shared, now, game.timerLength)
      : null;
  const card = useSentCard(game, tonight);
  // The sent card replaces the Confirm button: focus moves to the card.
  const sentShown = !!tonight.sent;
  useEffect(() => {
    if (sentShown && card.playing && document.activeElement === document.body)
      showTonight(cardId);
  }, [sentShown, card.playing, cardId]);
  // The role stays off the page until the player has turned their card over.
  const { dealt } = useOwnCard(game);
  const roleId =
    tonight.prompt && !dealt
      ? choiceRole(tonight.prompt.task, (id) => !!role(id))
      : null;
  if (tonight.puzzleOpen && rite)
    return (
      <PuzzleScreen
        screen={screen}
        game={game}
        waiting={tonight.waiting}
        onBack={() => tonight.setPuzzleOpen(false)}
        onTonight={() => {
          tonight.setPuzzleOpen(false);
          showTonight(cardId);
        }}
      />
    );
  return (
    <div className="night-screen" ref={screen}>
      <section
        id={cardId}
        data-slot="tonight-card"
        className={'tonight-card' + (flash ? ' rite-flash' : '')}
        aria-label="Tonight"
        data-state={game.automatic?.reopen ? 'ended' : tonight.state}
        data-urgent={clock?.urgent || undefined}
        data-tutorial="flow-panel"
        tabIndex={-1}
      >
        {game.automatic?.reopen ? (
          <ReopenNightChoice game={game} refresh={refresh} />
        ) : tonight.sent && tonight.prompt ? (
          <ChoiceHead
            clock={clock}
            figures={figures}
            roleId={roleId}
            body={
              <NightChoiceSent
                game={game}
                prompt={tonight.prompt}
                choice={tonight.sent}
                answers={card.answers}
                playing={card.playing}
                answerPlaying={card.answerPlaying}
                kind={tonight.prompt.kind ?? null}
              />
            }
            foot={
              tonight.state === 'choosing' &&
              !tonight.prompt.final && (
                <button
                  type="button"
                  className="secondary choice-change"
                  onClick={tonight.change}
                >
                  Change choice
                </button>
              )
            }
          />
        ) : tonight.state === 'choosing' && tonight.prompt ? (
          <TableNightChoice
            key={tonight.prompt.round + tonight.prompt.task}
            game={game}
            clock={clock}
            figures={figures}
            roleId={roleId}
            prompt={tonight.prompt}
            refresh={refresh}
            onSent={tonight.onSent}
          />
        ) : (
          <QuietNight
            game={game}
            state={tonight.state}
            clock={tableClock}
            solving={
              !!rite?.puzzle &&
              !['done', 'locked', 'day'].includes(rite.puzzle.phase)
            }
          />
        )}
        {!game.automatic?.reopen && tonight.state !== 'choosing' && (
          <AiTablePause automatic={game.automatic} night />
        )}
        {hints}
        {actions}
      </section>
      {/* Without the Night Rite the puzzle opens from the navigation. */}
      {game.nightRite !== false && (
        <div className="night-side">
          {rite ? (
            <VigilRow
              game={game}
              rite={rite}
              onOpen={() => tonight.setPuzzleOpen(true)}
            />
          ) : (
            <AppLink href="/puzzles" className="panel puzzle-room-row">
              <span className="puzzle-room-icon" aria-hidden="true">
                <Puzzle />
              </span>
              <strong>Puzzle Room</strong>
              <ChevronRight aria-hidden="true" />
            </AppLink>
          )}
        </div>
      )}
    </div>
  );
}

/** The night with nothing left to choose: the time ran out, the choice went
 * away, or there was none. The dead have their own words. */
function QuietNight({
  game,
  state,
  clock,
  solving,
}: {
  game: GameView;
  state: Tonight['state'];
  clock: ChoiceClock | null;
  /** The player's vigil still has a puzzle to play. */
  solving: boolean;
}) {
  const me = game.players.find((p) => p.id === game.me);
  const decides = game.automatic
    ? 'Wait for dawn.'
    : 'The Storyteller will decide.';
  if (state === 'ended' || state === 'closed')
    return (
      <div className="panel quiet-night">
        <Hourglass aria-hidden="true" />
        <h2>{state === 'ended' ? 'Time is up' : 'Your night choice'}</h2>
        <p>
          {state === 'ended' && 'The night choice timer has ended. '}
          {decides}
        </p>
      </div>
    );
  const dead = me && !me.alive;
  return (
    <div className="panel quiet-night">
      {dead ? (
        <span className="quiet-night-face">
          <PlayerAvatar
            id={me.id}
            avatar={me.avatar}
            backdrop={me.backdrop}
            dead
          />
        </span>
      ) : (
        <Moon aria-hidden="true" />
      )}
      <h2>
        {dead
          ? 'You are dead'
          : game.choosesLast
            ? 'You choose last'
            : 'No choice tonight'}
      </h2>
      {game.nightNote && <p>{game.nightNote}</p>}
      <p>
        {solving
          ? 'Solve the puzzle with your vigil until dawn.'
          : 'Wait for dawn.'}
      </p>
      {clock && <Fuse clock={clock} />}
    </div>
  );
}

/** What the player's vigil is doing, for its row. */
const OPEN_VIGIL = 'Solve it before dawn.';
function vigilStatus(rite: PlayerRite): string {
  const p = rite.puzzle;
  if (rite.status === 'complete') return 'The Rite is complete.';
  if (!p) return rite.redealing ? 'Preparing your puzzle.' : OPEN_VIGIL;
  if (p.vote && !p.vote.answered && p.vote.canVote)
    return 'Your vigil is voting.';
  switch (p.phase) {
    case 'lock':
      return 'Opens after the night choices.';
    case 'wait':
      return 'Waiting for your turn.';
    case 'turn':
      return 'Your turn.';
    case 'locked':
      return 'Sealed until dawn.';
    case 'done':
      return 'Solved tonight.';
    default:
      return OPEN_VIGIL;
  }
}

/**
 * The way to the player's vigil. It has the same words and marks for every
 * player at the same point of the Rite, whether or not they have a night
 * choice, so a glance at a phone gives nothing away.
 */
function VigilRow({
  game,
  rite,
  onOpen,
}: {
  game: GameView;
  rite: PlayerRite;
  onOpen: () => void;
}) {
  // The turn cue sounds here too, so a player waiting on this screen hears it.
  const phase = rite.puzzle?.phase;
  const previous = useRef(phase);
  useEffect(() => {
    if (phase === 'turn' && previous.current === 'wait')
      playSound('rite.turn.start', undefined, { fallback: 'phase' });
    previous.current = phase;
  }, [phase]);
  const seats = new Map(game.players.map((p) => [p.id, p]));
  const members = rite.squad.members;
  const others = members.filter((m) => m.id !== game.me).map((m) => m.name);
  return (
    <section className="panel vigil-row" aria-label="Your vigil">
      <NightRiteMark />
      <div className="vigil-text">
        <h2>Night Rite</h2>
        <p className="vigil-status" data-turn={phase === 'turn' || undefined}>
          {vigilStatus(rite)}
        </p>
        <span className="vigil-members">
          {members.map((m) => (
            <span key={m.id} className="vigil-member">
              <PlayerAvatar
                id={m.id}
                avatar={seats.get(m.id)?.avatar}
                backdrop={seats.get(m.id)?.backdrop}
              />
            </span>
          ))}
          <span className="sr-only">
            {others.length ? `With ${others.join(', ')}` : 'Just you'}
          </span>
        </span>
      </div>
      <button
        type="button"
        className="secondary"
        aria-label="Open puzzle"
        onClick={onOpen}
      >
        Open
      </button>
    </section>
  );
}

/** The vigil's puzzle on its own screen, with Back to the night screen. */
function PuzzleScreen({
  screen,
  game,
  waiting,
  onBack,
  onTonight,
}: {
  screen: Ref<HTMLDivElement>;
  game: GameView;
  waiting: boolean;
  onBack: () => void;
  onTonight: () => void;
}) {
  return (
    <div className="vigil-screen" ref={screen}>
      <button type="button" className="secondary vigil-back" onClick={onBack}>
        <ArrowLeft aria-hidden="true" />
        Back
      </button>
      {waiting && (
        <output className="night-choice-notice">
          <strong>Your night choice is waiting.</strong>
          <button type="button" className="primary" onClick={onTonight}>
            Go to Tonight
          </button>
        </output>
      )}
      <NightRite key={`${game.code}:${game.me}:play`} game={game} />
    </div>
  );
}
