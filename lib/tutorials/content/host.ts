import type { Tutorial } from '../types.ts';
// ---------------------------------------------------------------------------
// The Storyteller tour. Two chapters: lobby setup, then running the
// game once it starts. Shown only to the Storyteller (never requested for a
// seated player): guests every time they host a table, accounts the first
// time. Skipping either chapter ends the whole tour. Web only for now: the
// iPhone client can host, but its triggers and spotlight targets would need
// client layouts. Mobile shells now use these web tutorials too.
// ---------------------------------------------------------------------------
export const HOST_TOUR: Tutorial[] = [
  {
    id: 'tour.lobby',
    kind: 'tour',
    group: 'tour',
    title: 'Storyteller tour',
    summary: 'Lobby setup and running nights and days.',
    audience: 'host',
    platforms: ['web'],
    tab: 'flow',
    // The chapter visits Setup (the Seats tab before the first night), so
    // that section's popup is not needed after.
    covers: ['section.host-seats'],
    steps: [
      {
        title: 'You are the Storyteller',
        body: 'This tour shows the controls only you can see: setting up the lobby, starting the game, and running nights, days and the Night Rite. Players never see any of it. Skip it at any step and replay it from Help.',
        noRite: {
          body: 'This tour shows the controls only you can see: setting up the lobby, starting the game, and running nights and days. Players never see any of it. Skip it at any step and replay it from Help.',
        },
        illustration: 'welcome',
      },
      {
        title: 'Roles',
        body: 'Setup has four steps, each with a lantern that lights once nothing is left to do there. Tap one to open its step. In Roles, choose the script (Standard for 5–10 players and Plus for 8–20; a larger Standard table is told to switch to Plus), the role distribution, and a role preset, Randomize or your own role set.',
        target: 'setup-roles',
        tab: 'seats',
        illustration: 'script',
      },
      {
        title: 'Seats',
        body: 'In Seats, give each role and curse of the role set to a player: tap it and then the player, or drag it there. Drag it back to the tray, or tap it and then Take it back, to change your mind. Characters stay hidden until the first night starts.',
        target: 'setup-seats',
        tab: 'seats',
        illustration: 'character',
      },
      {
        title: 'Setup picks',
        body: 'In Setup, each choice your roles and curses need has a card, such as targets, wards and masks. Each stays empty until you choose it yourself and saves as you make it.',
        target: 'setup-picks',
        tab: 'seats',
        illustration: 'character',
      },
      {
        title: 'Night Rite and vigils',
        body: 'In Night Rite, choose whether to run it (it is off until you turn it on), which patterns it uses and the night it opens. Drag each player to a vigil, or tap the player and then the vigil, or press Shuffle vigils and move players afterward. The game can’t start until everyone is in a vigil.',
        target: 'setup-rite',
        tab: 'seats',
        illustration: 'night',
      },
      {
        title: 'Invite your players',
        body: 'Players join on their own phones with this six-letter code and choose their own seats round the fire. Read the code out, share the link, or invite signed-in friends straight to the table. Tap a player to remove them.',
        target: 'session-code',
        tab: 'flow',
        illustration: 'invite',
      },
      {
        title: 'Start the game',
        body: 'Each unlit lantern says what is still missing, and a tap opens its step. When all four are lit and everyone has a seat, press Start the first night and everyone moves to it together.',
        target: 'flow-actions',
        tab: 'flow',
        illustration: 'day-night',
      },
      {
        title: 'Your settings',
        body: 'Settings holds your own sound, role tip and privacy preferences. They never change what players see.',
        target: 'table-settings',
        illustration: 'settings',
      },
      {
        title: 'Next: running the game',
        body: 'The tour continues when the game starts.',
        illustration: 'flow',
      },
    ],
  },
  {
    id: 'tour.play',
    kind: 'tour',
    group: 'tour',
    title: 'Running the game',
    summary: 'Nights, days, timers and undo.',
    audience: 'host',
    platforms: ['web'],
    tab: 'flow',
    covers: ['section.host-controls'],
    steps: [
      {
        title: 'Your next task',
        body: 'At night this panel follows the night order: the app finishes every task that needs no decision, and you answer the others one at a time. By day its gold button is the next step, such as Open nominations or End the day. What needs you now and the whole town follow below it.',
        target: 'flow-panel',
        tab: 'flow',
        illustration: 'flow',
      },
      {
        title: 'Night answers',
        body: 'The app stops at a task that needs you, such as an answer that has to be false. A notice shows it when you are on another tab. Players get tonight’s results together, once every task is done.',
        illustration: 'night',
      },
      {
        title: 'Timers',
        body: 'Take 15 seconds off, pause or resume, or add 15 seconds. At night the same buttons move the players’ time to choose. Timers keep running on the server even if your screen sleeps. When a phase’s time is up, it waits for you to start the next one.',
        target: 'timer-actions',
        illustration: 'clock',
      },
      {
        title: 'The Night Rite board',
        body: 'Once the Rite opens, this board shows each vigil’s progress and how many must finish. Open a vigil to see its puzzle and turn log, pass a stuck turn, or redeal its puzzle. Close Rite now ends tonight’s Rite early.',
        target: 'rite-host',
        tab: 'flow',
        illustration: 'night',
        rite: true,
      },
      {
        title: 'Undo and Decision history',
        body: 'Made a mistake? In Controls, Undo last decision takes back your last ruling after you confirm, and Decision history lists every ruling so you can revert to an earlier one. Advance phase moves the game on by hand, and Announce winners ends it.',
        target: 'host-controls',
        tab: 'control',
        illustration: 'recap',
      },
      {
        title: 'Help is here',
        body: 'Replay this tour or any section guide from Help.',
        target: 'help-button',
        illustration: 'help',
      },
      {
        title: 'You are ready',
        body: 'That is the tour. Enjoy running the table.',
        illustration: 'done',
      },
    ],
  },
];
// First-open tutorials for the Storyteller-only panels.
export const HOST_SECTIONS: Tutorial[] = [
  {
    id: 'section.host-seats',
    kind: 'section',
    section: 'host-seats',
    tab: 'seats',
    platforms: ['web'],
    title: 'Seats',
    summary: 'Every seat, its character and its status.',
    audience: 'host',
    steps: [
      {
        title: 'Seats',
        body: 'Before the first night this tab is Setup: the roles, seats, setup picks and Night Rite steps. Once the game starts it is Seats: every player with their character, whether they are alive, every status they carry and their vigil. Only you see the characters here.',
        noRite: {
          body: 'Before the first night this tab is Setup: the roles, seats and setup picks, and the step that turns on the Night Rite. Once the game starts it is Seats: every player with their character, whether they are alive and every status they carry. Only you see the characters here.',
        },
        illustration: 'seat',
      },
    ],
  },
  {
    id: 'section.host-controls',
    kind: 'section',
    section: 'host-controls',
    tab: 'control',
    platforms: ['web'],
    title: 'Controls',
    summary: 'Setup, timers, undo, decision history and ending the game.',
    audience: 'host',
    steps: [
      {
        title: 'Controls',
        body: 'In the lobby, Script setup and Night Rite open their setup steps. Timers sets each phase’s length in 15-second steps. During the game, Undo last decision takes back your last ruling, Decision history reverts to an earlier one, Advance phase moves the game on by hand and Announce winners ends it.',
        noRite: {
          body: 'In the lobby, Script setup opens its setup step. Timers sets each phase’s length in 15-second steps. During the game, Undo last decision takes back your last ruling, Decision history reverts to an earlier one, Advance phase moves the game on by hand and Announce winners ends it.',
        },
        target: 'host-controls',
        illustration: 'settings',
      },
    ],
  },
];
