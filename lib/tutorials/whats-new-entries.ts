import type { WhatsNewEntry } from './types.ts';

// The What's new page in Help. Add an entry at the TOP of this list
// for every release with changes players will notice. A new entry shows an
// unread dot on Help until the viewer opens What's new; no other change is
// needed. Write for players: what they will see or can now do, not how it
// was built. See docs/features.md#whats-new.
export const WHATS_NEW: WhatsNewEntry[] = [
  {
    date: '2027-01-01',
    id: '2027-01-01',
    points: [
      'A table that everyone has left now closes by itself: a lobby or a finished game after 30 minutes, a game in progress after 3 hours. Open it again before then and it stays. Finished games stay in your history.',
      'Need help? The new Support page has our email address. It is at the bottom of each main page, beside Privacy and Terms.',
    ],
  },
  {
    date: '2026-12-30',
    id: '2026-12-30-c',
    points: [
      'Divine Celestials has a new set of roles: 18 in the Standard version for 5 to 10 players, and 12 more in Plus for 8 to 20. Every role has its own drawn icon. Games being played keep their roles.',
      'New roles: the Celestial shields Good by day, the Quasar sees who visited whom, the Red Tulip breaks a curse in death, and an executed Aurora shows the town how many Evil players voted. The Solar Eclipse and the Dreameater join the Shinigami as Horrors.',
      'Four Travelers play for themselves in Divine Celestials: Loki takes the role of a dead player, Vayu sends visitors to somebody else, Isis revives the dead, and Wukong gathers abilities and names every role.',
      'The Oracle picks one of three questions a night. When a Comet identifies somebody, a comet falls on them at dawn and the whole town hears their alignment. The Amaterasu can secretly skip a night.',
      'With 7 or fewer players in Divine Celestials, the Horror first visits on Night 2.',
      'Advanced Rules now covers every Divine Celestials role too.',
      'For Storytellers: the setup warns you when a curse suits a role badly, keeps roles apart that spoil a game together, and lets you override that.',
    ],
  },
  {
    date: '2026-12-30',
    id: '2026-12-30-b',
    points: [
      'Advanced Rules, one tap from Rules: what to read to new players, and the exact ruling for the unusual cases of every Horrors of Fearville role and every curse.',
      'Harboured Secrets is coming. Tap the anchor on the Rules page to see its 18 roles and its curse, Lost.',
      'When a Vengeful player’s target does not die, everyone sees only that no one died. It no longer proves that the target is Evil or Neutral.',
      'Choose in person or online when you host a table, and turn Rated off for a game that changes nobody’s Elo. Every player’s lobby shows both.',
      'An eye on each curse’s icon says whether the player is told about it: open for a known curse, crossed out for a hidden one.',
      'On the Rules page, Plus roles are at the end of their own team. Tap revive or break in a role’s text to see exactly what it means.',
      'For Storytellers: switch the table between in person and online at any time, make a declaration for any player, and decide whether a Sinful player looks like a Haunt or a Horror.',
    ],
  },
  {
    date: '2026-12-30',
    id: '2026-12-30',
    points: [
      'Executioner: if your target dies in the night or leaves the table, the Storyteller gives you a new one, and you are told in private.',
      'Voodoo Doctor: you now choose from the living Villagers who carry no curse. Everyone else is marked as someone you cannot curse.',
      'For Storytellers: the app asks for an Executioner’s new target before the morning opens. The Jester can no longer be a target.',
    ],
  },
  {
    date: '2026-12-29',
    id: '2026-12-29-c',
    points: [
      'Fearville is black and orange again: a harvest sky and a deep orange moon behind the gate, and every page, scene and ending to match.',
      'Choose the background behind your character: ten to pick from, each in all eight colors. Your picture stays as it was, now with a moonrise behind it until you pick another.',
      'The Alchemist’s Laboratory has new liquids in rounder glass. Eyes, threads, spirals and stars swirl in them, and they are easier to tell apart if you are color blind.',
    ],
  },
  {
    date: '2026-12-29',
    id: '2026-12-29-b',
    points: [
      'Anyone can declare any declared role by day, so a declaration may be a lie. Everyone hears it, and only the Storyteller sees whether it is true.',
      'The app asks once more before you use an ability you have only once. You can turn that off in Settings.',
      'The Storyteller decides when each part of the day ends. At 0:00 the table waits, and a vote can change until the Storyteller closes it.',
      'When you play in person, every player’s phone rings when time is up. Your phone also buzzes while a night choice waits off your screen.',
      'At night everyone chooses at the same time, Fractured players and players woken by the Medium included. The night’s results then reach everyone together.',
      'In games without the Night Rite, tap Puzzle in the bar at any time. It tells you when your night choice, a vote or the end of the game is waiting, and your board is still there when you come back.',
      'For Storytellers: the app finishes every night task that needs no decision from you, and stops at the ones that do.',
    ],
  },
  {
    date: '2026-12-29',
    id: '2026-12-29-a',
    points: [
      'The Jester replaces the Drifter. Get executed and the game ends at once, with you as the only winner.',
      'Four roles have new names: the Apothecary is the Lamplighter, the Gargoyle is the Nightstalker, the Hexer is the Voodoo Doctor and the Ghoul is the Revenant.',
      'The Lamplighter now learns only whether a player is feared that night. Curses no longer show.',
      'The Vigilante, the Pastor and the Succubus are now in the Standard version. The Hunter, the Tracker and the Nightstalker are in Plus. Games being played keep their roles.',
      'Ten roles have new icons, and roles are listed by what they do. A role’s card names that too: Knowledge, Defense, Killing and so on.',
      'For Storytellers: every role and curse has a new strength, 2.5 against 2.5 is a fair game at every table size, and each curse shows whether its holder knows about it.',
    ],
  },
  {
    date: '2026-12-29',
    id: '2026-12-29',
    points: [
      'The Puzzle Room’s Ranks are now the Leaderboard: see the best three on a podium by Highscore, Fastest or Total, among friends or globally.',
      'Stuck on a puzzle? Concede it from the pause screen and watch it solve itself. Your own results show how many you completed and conceded.',
      'Challenge a friend face to face: pick who to duel and send your score to beat. Share a puzzle from your phone’s share sheet, or by link, text or email.',
      'Campaign levels show gold stars in an arc on the map, in a level’s popup and when you solve it. Other puzzles show just your score.',
      'Reset now asks before it puts a puzzle back to the start. Undo and Reset are matching buttons at the two ends of the row, with less text around the puzzles.',
      'Escape Fearville’s ending is lighter on your phone. If the page ever reloads, you land on your result with the same score.',
      'The Puzzle Room’s header is shorter, with the moon and drifting clouds behind it.',
    ],
  },
  {
    date: '2026-12-26',
    id: '2026-12-26-f',
    points: [
      'For Storytellers: a new table from the lobby to the end. Drag players around the fire, and follow four lanterns to the first night. Every choice is saved as you make it.',
      'Drag roles and curses onto players and back, and move players between vigils the same way, or tap one and then the place.',
      'The night is a path of lanterns: one for each task, lit with its result once it is done. Answer a task where it stands, and read the message before you send it. A feared or Drunk player’s true answer shows beside a false one.',
      'Announce all of the night’s deaths from one dawn screen.',
      'One card runs the day: the next step, and a clock you can stop or move by 15 seconds, at night too.',
      'Withdraw a nomination, clear an answer, or answer for everyone still waiting. You decide the end of the day: execute the leader or nobody.',
      'A tap on a player in Seats opens everything about them on one sheet, their curse and private notes included.',
      'Send one private message to several players at once.',
      'Name the winners, Travelers too, and correct them if you were wrong. Every page and everyone’s record follow.',
    ],
  },
  {
    date: '2026-12-26',
    id: '2026-12-26-e',
    points: [
      'In the lobby everyone sits around the fire. Tap a stump to sit there, and see who runs the table by their name and picture.',
      'Your role is dealt to you as a card, face down. Tap it when nobody is looking. It stays small at the top of every page, and its Rules button opens your own role.',
      'At night you choose players by their pictures, and a fuse burns down with your time.',
      'By day the town stands in a ring. Everyone has the same declaration button, so a tap gives nothing away.',
      'Nominate by tapping a picture. The nominee stands on the stage, and a lantern lights for every Yes until it is enough.',
      'Notes have a wall of every role with filters for In play, Possible and Ruled out, and a curse you noted sits right under the role.',
      'Conversations with the Storyteller are letters.',
      'Change your picture during a game too, and read the recaps of earlier games at the table while you play.',
      'When the game ends you see your own result first. You can change your MVP vote until the next game starts.',
      'Vibration can be switched off in Settings.',
    ],
  },
  {
    date: '2026-12-26',
    id: '2026-12-26-d',
    points: [
      'The Sphinx’s Riddles are now Crack the Case: there has been a killing in Fearville, and you know where. Work out who was standing there.',
      'The street is one picture now. Drag suspects and activities to their places, or tap one and then a place.',
      'Every case has a notes grid. Tap a square to rule it out, again to confirm it, and move or zoom the grid with your fingers.',
      'Tap a clue to cross it out, and pull the top edge of the clues to see more of them.',
      'Cases come in six sizes and strengths, from three suspects at level 1 to five at the top, with ten activities instead of five. Crack the Case has a campaign of its own, too.',
    ],
  },
  {
    date: '2026-12-26',
    id: '2026-12-26-c',
    points: [
      'Every phase of a game now has its own place: the town by night, the square by day, and the court with its stage for nominations and votes.',
      'Night falls and the sun rises over the town itself, and a sign drops in for every other phase.',
      'A death crosses out the player’s picture, and a wooden Doomed plank lands on a nominee the moment the votes are enough.',
      'A game ends at the open town gate when Good wins, and under the burning chapel when Evil wins.',
    ],
  },
  {
    date: '2026-12-26',
    id: '2026-12-26-b',
    points: [
      'The Puzzle Room has a new screen: pick a game by its picture, set the Difficulty Level from 1 to 10 and press Play. Levels 7 to 10 are new, with larger Escape Fearville boards and more liquids in the Alchemist’s Laboratory. The Sphinx’s Riddles stop at level 6 for now.',
      'Every puzzle has a clock now. Tap it to pause: the puzzle is hidden and the time stands still until you resume. Leaving the app pauses too.',
      'Leave a puzzle whenever you like. Continue, under the game’s name, brings it back as you left it, on another device too when you are signed in.',
      'Save the puzzles you like and find them in the Saved tab.',
      'New: a campaign for Escape Fearville and for the Alchemist’s Laboratory. Follow the lane through the graveyard, ten puzzles each, all the way to the crypt.',
      'Puzzles no longer give hints, and the Ritual of Divination is taking a rest.',
    ],
  },
  {
    date: '2026-12-26',
    points: [
      'Play opens at the town gate. Type a table’s code on six stones, see whose table it is before you sit down, and watch the gate open as you enter. The Storyteller now picks the script while hosting.',
      'Your profile is you, in a boat on the lake, with your level around the moon, a name plate and a badge for your rank. Your name, username, character and photo are all changed in one place.',
      'On Social your friends sit around a campfire. Tap one to see how they play and when they were last here, or to invite them to your table.',
      'History lists every game with your role and how it ended, and shows stars on the ones you can still rate.',
      'The Rules page has shop signs for the scripts and a tile for every role and curse. Tap one for its night order, rulings and tips.',
      'Settings save themselves as you change them.',
      'Other players see your display name and username, never the name of your Google or Apple account.',
    ],
  },
  {
    date: '2026-12-25',
    points: [
      'Fearville has a new look: a moonlit town in blue and gold, with new frames, buttons and lettering on every screen, puzzles included.',
      'Play, Puzzles, Social, Rules and Profile each have their own drawn place behind them, from the town gate to the lake.',
      'Every Horrors of Fearville role and curse has a new drawn icon.',
      'On a phone the bar at the bottom shows icons only, and the one you are on is lit. Account is now called Profile.',
    ],
  },
  {
    date: '2026-12-18',
    points: [
      'New: Online Play, for tables that are not in one room. Tick Online Play when you host a game and the table gets a Village Square: a text chat for everyone at the table, in the Messages tab. It is quiet at night.',
      'During Discovery at an Online Play table, each player can open a house, lock or unlock its door, invite others in, or knock at a locked door, and talk there in private. Everyone can see who is in which house, and the Storyteller always enters in plain sight.',
      'What is said in a house is not kept. You read only what is said while you are inside, and it is gone when you leave. Village Square text stays with the game’s recap for the signed-in players and Storyteller who took part.',
      'If your connection drops while you are in a house, your place is held for 30 seconds.',
      'You can report a message or a player’s conduct at an Online Play table. Reporting a house message keeps that one message for the moderators and nothing else.',
      'The Storyteller can announce to the whole table, call everyone back to the Village Square, close a house, and restrict a player’s chat for the game.',
    ],
  },
  {
    date: '2026-12-15',
    points: [
      'The four avatars have names: Theo, Edward, Gwendolyn and Silia.',
      'Portraits now stand in a Gothic arch on one of eight jewel colors, each with its own glow and pattern, and hats and horns rise above the frame.',
      'The appearance picker is shorter: pick a character, then one of eight color dots. A lock shows which colors other players already hold.',
    ],
  },
  {
    date: '2026-12-12',
    id: '2026-12-12-b',
    points: [
      'Divine Celestials replaces Holy Moon and Stars. Like Horrors of Fearville it comes in two versions: Divine Celestials seats 5–10 players and Divine Celestials Plus 8–20 with extra roles (18 roles and 30 roles). The Rules page explains every role, marks the Plus-only ones and shows how many of each team are dealt.',
      'Divine Celestials has no Fools team now: like Horrors of Fearville, the Storyteller places curses on some Villagers instead.',
      'New Villagers: the Quasar, Oracle, Halo, Comet, Guardian Angel, Eclipse and Polestar, plus the Constellation and Nova in Plus. New Haunts: the Sunspot, Black Hole and Ill Omen, plus the Red Giant in Plus. New Horror in Plus: the Supernova.',
      'The Astrologist, Stargazer, Prophet, Medium, Gravedigger, Priest, Necromancer, Celestial, Nightmare, Werewolf, Dreameater, Grim Reaper, Astrophage and Miasma work in new ways; check their role texts before you play.',
      'The Atheist, Spirit, Mystic, Diviner, Fateweaver, Lost Soul, Zealot, Dazed and Moonshiner have retired. The old Constellation is replaced by a new Plus role of the same name.',
    ],
  },
  {
    date: '2026-12-12',
    points: [
      'Horrors of Fearville has its final roles. The Sphinx is now the Gargoyle, and the Horror’s bluffs are now called masks. The Rules page explains every role.',
      'New in Standard and Plus: the Carpenter, Apothecary and Tracker for the Villagers, and the Drifter for the Travelers.',
      'New in Plus only: the Mayor, Medium, Body Double, Pastor, Magistrate and Exorcist for the Villagers, the Juror for the Travelers, the Succubus and Hexer for the Haunts, and the Ghoul as a Horror.',
      'The Bodyguard, Psychic, Sheriff and Researcher have retired.',
      'Every game except Sandbox is now rated, even with guests or Travelers at the table. Guests, and anyone already playing another rated game, play without an Elo change. Each game moves your rating about a third as much as before.',
      'After each vote, the nomination timer starts again from its full time. Every timer now shows minutes and seconds, like 2:30.',
      'The Night Rite is off at new tables until the Storyteller turns it on.',
    ],
  },
  {
    date: '2026-12-11',
    points: [
      'New: this What’s new page. Open it from Help to see what changed in each update. A dot on Help means there is something you haven’t read yet.',
      'Horrors of Fearville has no Fools team now. Instead the Storyteller places curses on some Villagers; the Rules page explains each curse.',
      'Horrors of Fearville comes in two versions: Standard for 5–10 players and Plus for 8–20, with extra Plus-only roles.',
      'The Storyteller now chooses every setup pick (curses, targets, wards and the Horror’s bluffs) before the game starts.',
      'The vote dialog starts on Abstain, and on phones your vote button stays beside your vote status.',
      'Seated players are told when the Storyteller closes the lobby.',
      'A bigger Claim seat button in the lobby.',
      'The game-end popup names the winner in one sentence and asks for your feedback.',
      'New hand-drawn avatars, and you can choose a background color for yours.',
      'Deaths no longer play an animation.',
      'Smaller polish: a themed page for broken links, one heading font, the Gargoyle’s street shows when there is more to scroll, and the Puzzle Room brings the board into view when a puzzle starts.',
    ],
  },
];
