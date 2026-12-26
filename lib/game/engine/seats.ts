import {
  validAvatar,
  normalizeAvatar,
  isPresetAvatar,
  resolvedAvatars,
  assignAvatars,
} from '../avatars.ts';
import { validDeathEffect } from '../cosmetics.ts';
import {
  seatLimit,
  type Game,
  type Actor,
  type Command,
  type Player,
} from '../types.ts';
import { recapOf, returnToLobby } from '../lobby.ts';
import {
  afterNightChoice,
  choiceLapsed,
  nightChoiceDeadlineFor,
  openChoiceWindow,
  validateChoice,
} from '../rules/choices.ts';
import { savedGame } from '../saved-state.ts';
import { moveToSeat, seatsForMove } from '../seat-order.ts';
import {
  requireThat,
  person,
  clean,
  message,
  nameOf,
  log,
  masksTaskKey,
} from './shared.ts';
import { lastMarkedNight, notebookProblem } from '../notebook.ts';
import { tasks, nightChoiceTask, UNSAVED } from './lifecycle.ts';
import { resetOnline } from '../online.ts';
export function executeSeatCommand(
  g: Game,
  actor: Actor,
  c: Command,
  now: number,
): string | undefined {
  if (c.action === 'claimSeat' || c.action === 'leaveSeat') {
    requireThat(g.phase === 'lobby', 'Seats can only be changed in the lobby.');
    requireThat(!actor.host, 'Players choose their own seats.');
    const player = person(g, actor.id);
    let message = 'Seat released.';
    if (c.action === 'leaveSeat') player.seat = 0;
    else {
      const seat = Number(c.seat);
      requireThat(
        Number.isInteger(seat) && seat >= 1 && seat <= seatLimit(g),
        'Choose a valid seat.',
      );
      // A seated player moves straight to the open seat they claim.
      requireThat(
        !g.players.some((p) => p !== player && p.seat === seat),
        'That seat was just claimed. Choose another.',
      );
      message =
        player.seat && player.seat !== seat ? 'Seat changed.' : 'Seat claimed.';
      player.seat = seat;
    }
    g.history = [];
    return message;
  }
  // The Storyteller changes the seat order: the player ends in the seat
  // asked for and the others shift so the seats stay 1 to n. Roles, curses
  // and picks belong to players, so they move with them.
  if (c.action === 'moveSeat') {
    requireThat(g.phase === 'lobby', 'Seats can only be changed in the lobby.');
    requireThat(actor.host, 'Only the Storyteller can do that.');
    const player = person(g, c.player);
    const seat = Number(c.seat);
    const last = seatsForMove(g.players, player);
    requireThat(
      Number.isInteger(seat) && seat >= 1 && seat <= last,
      `Choose a seat from 1 to ${last}.`,
    );
    const seated = player.seat > 0;
    moveToSeat(g.players, player, seat);
    // Like a player's own seat change, this clears rewind points.
    g.history = [];
    return seated
      ? `Moved ${player.name} to seat ${seat}.`
      : `Seated ${player.name} in seat ${seat}.`;
  }
  if (c.action === 'mvpVote') {
    const current = g.phase === 'ended' ? recapOf(g, now) : null;
    const recap =
      current?.id === c.recap
        ? current
        : g.recaps?.find((r) => r.id === c.recap);
    requireThat(recap, 'Choose a completed session.');
    requireThat(
      actor.host || recap.players.some((p) => p.id === actor.id),
      'Only participants can vote.',
    );
    const target = clean(c.player);
    requireThat(
      recap.players.some((p) => p.id === target),
      'Choose a player from this session.',
    );
    requireThat(
      actor.host || target !== actor.id,
      'You cannot vote for yourself.',
    );
    const votes =
      current === recap ? (g.mvpVotes ??= {}) : (recap.votes ??= {});
    const key = actor.host ? 'host' : actor.id;
    const picks = votes[key] ?? [];
    requireThat(!picks.includes(target), 'You already voted for this player.');
    requireThat(
      picks.length < (actor.host ? 3 : 1),
      'You have used all your MVP votes.',
    );
    votes[key] = [...picks, target];
    return 'MVP vote saved.';
  }
  if (c.action === 'saveNotebook') {
    requireThat(!actor.host, 'Only players have notebooks.');
    const book = c.notebook as import('../types.ts').Notebook;
    if (c.started === g.gameStartedAt && g.gameStartedAt !== undefined) {
      const problem = notebookProblem(book, {
        players: g.players.map((p) => p.id),
        // A rewind goes back a night but keeps notebooks, so marks it
        // already holds on a later night stay valid.
        nights: Math.max(g.night, lastMarkedNight(g.notebooks?.[actor.id])),
      });
      requireThat(!problem, problem ?? '');
      (g.notebooks ??= {})[actor.id] = structuredClone(book);
    } else {
      const recap = g.recaps?.find(
        (r) => r.started !== undefined && r.started === c.started,
      );
      const archived = recap?.players.find((p) => p.id === actor.id);
      requireThat(archived, 'This notebook belongs to a different game.');
      const problem = notebookProblem(book, {
        players: recap!.players.map((p) => p.id),
        nights: Math.max(
          lastMarkedNight(archived.notebook),
          ...recap!.decisions.map((d) => d.night ?? 0),
        ),
      });
      requireThat(!problem, problem ?? '');
      archived.notebook = structuredClone(book);
    }
    return 'Notes saved.';
  }
  if (c.action === 'setAvatar') {
    requireThat(
      g.phase === 'lobby',
      'Appearance can only be changed in the pregame lobby.',
    );
    const player = g.players.find((p) => p.id === actor.id && !p.departed);
    requireThat(
      !actor.host && player,
      'Choose your own player seat to change its avatar.',
    );
    requireThat(
      validAvatar(c.avatar),
      'Choose a preset or a small JPEG portrait.',
    );
    requireThat(
      c.deathEffect === undefined || validDeathEffect(c.deathEffect),
      'Choose a death effect.',
    );
    // Retired preset ids from older clients become their mapped preset.
    const avatar = normalizeAvatar(c.avatar)!;
    const avatars = resolvedAvatars(g.players);
    requireThat(
      !isPresetAvatar(avatar) ||
        !g.players.some(
          (p) => p.id !== player.id && avatars.get(p.id) === avatar,
        ),
      'That avatar and color are already taken. Choose another color or upload a photo.',
    );
    assignAvatars(g.players);
    player.avatar = avatar;
    if (validDeathEffect(c.deathEffect)) player.deathEffect = c.deathEffect;
    return 'Avatar updated.';
  }
  if (c.action === 'returnLobby') {
    if (g.phase === 'lobby') return 'Already in the lobby.';
    requireThat(
      c.recap === undefined || c.recap === recapOf(g, now).id,
      'This is a different game. Review its recap first.',
    );
    requireThat(
      g.phase === 'ended',
      'The game must end before returning to the lobby.',
    );
    return returnToLobby(g, now);
  }
  if (c.action === 'nightDefer') {
    requireThat(g.phase === 'night', 'It is not night.');
    if (c.night !== undefined)
      requireThat(
        c.night === g.night,
        'The night changed. Review this task again.',
      );
    const task = tasks(g).find((t) => !t.done);
    requireThat(task, 'No night task remains.');
    if (c.task !== undefined)
      requireThat(
        c.task === task.key,
        'The active night task changed. Review it again.',
      );
    g.deferredNightTasks ??= [];
    requireThat(
      !g.deferredNightTasks.includes(task.key),
      'This is the last deferred task. Resolve or skip it before dawn.',
    );
    g.deferredNightTasks.push(task.key);
    return `Set ${task.name} aside. It will return after the other night tasks.`;
  }
  if (c.action === 'nightChoice') {
    const task = nightChoiceTask(g, actor.id);
    requireThat(
      !task || now < nightChoiceDeadlineFor(g, task),
      g.director
        ? 'The time for this choice has ended.'
        : 'The night choice timer has ended. The Storyteller will decide.',
    );
    requireThat(
      !actor.host &&
        task &&
        task.player === actor.id &&
        // A player who must not learn their role posts an opaque key.
        (task.key === c.task ||
          (masksTaskKey(person(g, actor.id)) && c.task === 'choice')) &&
        task.round === c.round,
      'This night choice is no longer available.',
    );

    g.nightChoices ??= {};
    g.nightChoices[task.key] = validateChoice(g, task, c);
    afterNightChoice(g, task, now);
    if (g.director)
      return g.nightChoices[task.key].pass ? 'Pass sent.' : 'Choice sent.';
    return g.nightChoices[task.key].pass
      ? 'Pass sent. The Storyteller will confirm.'
      : 'Choice sent. Waiting for the Storyteller to confirm.';
  }
  // Automatic play: a seat whose renewed window ran out asks for another.
  // Nobody can ask for it, and nothing is ever chosen for it.
  if (c.action === 'reopenChoice') {
    const task = nightChoiceTask(g, actor.id);
    requireThat(
      !actor.host && task && choiceLapsed(g, task, now),
      'There is no choice to open again.',
    );
    openChoiceWindow(g, task.key, now);
    return 'Your choice is open again.';
  }

  if (c.action === 'chat') {
    const channel = g.hms?.channel;
    const to =
      c.to === 'channel' &&
      channel &&
      g.phase === 'night' &&
      (actor.id === channel.a || actor.id === channel.b)
        ? 'channel:' + channel.id
        : actor.host
          ? clean(c.to)
          : 'host';
    requireThat(
      to.startsWith('channel:') ||
        to === 'host' ||
        to === 'all' ||
        g.players.some((p) => p.id === to && !p.departed),
      'Choose a recipient.',
    );
    // Nobody reads a message to the Storyteller at a table the server
    // runs, so none is taken.
    requireThat(
      !g.automatic || to.startsWith('channel:'),
      'Nobody reads messages to the Storyteller at this table.',
    );
    const text = clean(c.text, 4000);
    requireThat(text, 'Write a message.');
    if (c.messageId !== undefined) {
      requireThat(
        typeof c.messageId === 'string' && /^[a-f0-9-]{36}$/i.test(c.messageId),
        'Invalid message identifier.',
      );
      const previous = g.messages.find((m) => m.id === c.messageId);
      if (previous) {
        requireThat(
          previous.from === actor.id &&
            previous.to === to &&
            previous.text === text,
          'Message identifier already used.',
        );
        return 'Message sent.';
      }
    }
    message(g, to, text, now, 'chat', actor.id);
    // The client's id makes a retry find this message instead of sending it
    // twice, in the Medium's channel too.
    if (typeof c.messageId === 'string')
      g.messages[g.messages.length - 1].id = c.messageId;
    if (to.startsWith('channel:'))
      return 'Message sent through the Medium’s channel.';
    return (
      'Send this message ' +
      (to === 'all'
        ? 'to everyone'
        : `to ${to === 'host' ? 'the Storyteller' : nameOf(g, to)}`) +
      ':\n' +
      text
    );
  }
  if (c.action === 'undo' || c.action === 'rewind') {
    if (c.action === 'undo' && c.history !== undefined)
      requireThat(
        c.history === g.history.at(-1)?.id,
        'A newer decision was made. Choose the decision to restore.',
      );
    const index =
      c.action === 'undo'
        ? g.history.length - 1
        : g.history.findIndex((h) => h.id === c.history);
    requireThat(index >= 0, 'No saved decision to restore.');
    const entry = g.history[index];
    const state = savedGame(entry.before);
    const heldNight = g.nightChoicePausedAt !== undefined;
    // Names belong to the current membership, including snapshots stored
    // separately from the live table before a member was renamed.
    state.hostName = g.hostName;
    for (const player of state.players) {
      const current = g.players.find((p) => p.id === player.id);
      if (current) player.name = current.name;
    }
    requireThat(
      g.players.every((p) => state.players.some((q: Player) => q.id === p.id)),
      'Cannot rewind before a player joined. Correct seats manually.',
    );
    // The table becomes the snapshot exactly: a field the game gained after
    // the snapshot was taken goes, whatever it is. What a snapshot never
    // holds stays as it is now.
    for (const key of Object.keys(g))
      if (!UNSAVED.has(key))
        delete (g as unknown as Record<string, unknown>)[key];
    Object.assign(g, state);
    resetOnline(g);
    g.history = g.history.slice(0, index);
    if (g.deadline !== null) {
      g.remaining = Math.max(1, Math.ceil((g.deadline - entry.at) / 1000));
      g.deadline = null;
    }
    // So does a pause of the night choices: they keep the time they had.
    if (heldNight && g.phase === 'night') g.nightChoicePausedAt ??= entry.at;
    message(
      g,
      'all',
      'The Storyteller corrected an earlier decision. Check the current phase and your character. Previously delivered information cannot be unseen.',
      now,
      'correction',
    );
    log(g, `Restored state before: ${entry.text}`, now, true);
    return (
      'Restore the entire game state before “' +
      entry.text +
      '”. Later game decisions will be reverted; messages remain, and any active timer will be paused.'
    );
  }
}
