// The exact rules of every Divine Celestials role, one entry for each role id:
// a changed role changes its entry. tests/hms-rulings.test.ts plays the cases
// that no other test covers.
//
// "When", "choice" and "does" show at every table, so a Standard role names no
// Plus role there. A ruling that names one is left out where it can't be dealt.
import { ORACLE_BANK, questionText } from '../oracle.ts';
import type { RoleRulings } from '../rulings.ts';

const ANYONE_ELSE = 'Another living player. This is a visit.';
const NOBODY = 'You choose nobody and visit nobody.';
const LEARN_AGAIN =
  'If your table completes a Night Rite, you learn again on the next night.';
const SPENT_BY_FEAR =
  'If you are feared or Drunk, your ability is still spent, and you are not told that it failed.';
const FEW_LEFT =
  'You can do this only while at least 5 players are alive, you included.';
/** Two roles take over the ability of somebody who died. */
const PASSED_ON =
  'The abilities you can take over are those of the Astrologist, Insomniac, Halo, Oracle, Comet, Sunlight, Prophet, Quasar and Amaterasu.';

/** The Oracle's questions that open on a night, with a role in the ones that
 * need one. */
const EXAMPLES: Record<string, string> = {
  inGame: 'phobos',
  traveler: 'loki',
  isRole: 'halo',
};
const questions = (from: number) =>
  Object.keys(ORACLE_BANK)
    .filter((id) => ORACLE_BANK[id].from === from)
    .map((id) =>
      questionText(
        {
          id,
          role: EXAMPLES[id],
          curse: 'vengeful',
          count: '2',
          player: 'X',
          other: 'Y',
        },
        (name) => name,
      ),
    )
    .join(' ');

export const HMS_RULINGS: Record<string, RoleRulings> = {
  astronaut: {
    when: 'The first night.',
    does: 'You learn how many seats away the nearest player who counts as Evil sits. 1 is the seat beside you.',
    rulings: [
      NOBODY,
      'Seats are counted the shorter way around the table.',
      'A Haunt, the Horror and a Sinful Villager count as Evil. A Traveler does not.',
      'A Villager the Black Hole makes Sinful tonight already counts.',
      'If you are Drunk, or the Solar Eclipse visits you on the first night, the number may be false.',
      'Phobos cannot fear you, because you visit nobody.',
      LEARN_AGAIN,
    ],
  },
  astrologist: {
    when: 'Every night.',
    does: 'You learn one Villager role that a player has. The Storyteller picks which.',
    rulings: [
      NOBODY,
      'You are not told who has the role.',
      'It is never your own role, and never one you learned on an earlier night.',
      'The role of a dead player can be picked.',
      'A Fractured player counts only as the role they were dealt.',
      'Once you have learned them all, you are told that there are no more.',
      'If you are feared or Drunk, the role may be one nobody has.',
    ],
  },
  stargazer: {
    when: 'You visit on the first night. You learn every night after it.',
    choice: ANYONE_ELSE,
    does: 'You learn the names of everybody who visited that player tonight.',
    rulings: [
      'You watch the same player for the whole game, even after they die.',
      'You learn after every visit of the night has been made.',
      'You learn who visited, not what they did or how often.',
      'A feared player still visits, so you learn their name too.',
      'If you are feared on the first night, you still watch the player you chose. If you are feared or Drunk on a later night, the names may be false.',
      'If Vayu sends your visit to somebody else, you watch that player instead. You are not told, and your page still names Vayu.',
      'A Dreameater visits every player they guess about, so you can learn their name.',
    ],
  },
  insomniac: {
    when: 'Every night, after the visits.',
    does: 'You learn the names of everybody who visited you, and how many of your 2 living neighbors visited somebody.',
    rulings: [
      NOBODY,
      'Your neighbors are the nearest players on each side who were alive when the night began. Dead players are skipped.',
      'A neighbor who visited you counts too. A Halo who visited only themselves does not.',
      'You are not told which neighbor it was.',
      'You learn the name of a visitor who was feared too, but never what a visit did.',
      'If you are feared or Drunk, the names and the number may be false.',
    ],
  },
  halo: {
    when: 'Every night.',
    choice: 'Any living player, yourself included. This is a visit.',
    does: 'You learn how many of their 2 living neighbors count as Evil: 0, 1 or 2.',
    rulings: [
      'Their neighbors are the nearest players on each side who were alive when the night began. Dead players are skipped.',
      'The player you visit is not counted.',
      'A Sinful Villager counts as Evil. A Traveler does not.',
      'You can be one of the neighbors.',
      'If you are feared or Drunk, the number may be false.',
      'If Vayu sends your visit to somebody else, the number is about that player’s neighbors.',
    ],
  },
  oracle: {
    when: 'Every night.',
    choice:
      'One of three questions. The Storyteller approves all three before the night begins.',
    does: 'You learn the answer, “Yes” or “No”.',
    rulings: [
      'You visit nobody, whoever the question is about.',
      'If you submit no question, you learn nothing, and the three are gone.',
      'Once you have seen a question, it never comes back, chosen or not.',
      'The questions below name X, Y, a role, a curse and a number only as examples. The Storyteller picks the players.',
      `From Night 1: ${questions(1)}`,
      `From Night 2: ${questions(2)}`,
      `From Night 4: ${questions(4)}`,
      'On Night 1 you see one Evil role and two Villager roles. One or two of the three are in the game.',
      'On Nights 2 and 3 at least one of the three comes from the Night 2 questions. From Night 4 at least two come from the Night 4 questions.',
      'Players sit next to each other, or within 2 seats, with dead players counted. Your living neighbors are the nearest living player on each side.',
      'A Sinful Villager counts as Evil. If a question is whether they are the Horror, the Storyteller decides the answer, unless the real Horror settles it.',
      'A Haunt that was brought back has still died.',
      'If you are feared or Drunk, the Storyteller picks the answer.',
    ],
  },
  asterism: {
    when: 'The first night.',
    does: 'You learn the names of 3 players. Exactly 1 of them counts as Evil.',
    rulings: [
      NOBODY,
      'The Storyteller picks all three. You are never one of them.',
      'You are not told which one it is.',
      'A Sinful Villager counts as Evil, so the one can be a Good player. A Traveler does not count as Evil.',
      'If you are Drunk, or the Solar Eclipse visits you on the first night, any number of them can be Evil.',
      LEARN_AGAIN,
    ],
  },
  comet: {
    when: 'Once per game, on any night. You may pass to keep it.',
    choice: ANYONE_ELSE,
    does: 'At dawn everybody hears whether that player is Good, Evil or Neutral.',
    rulings: [
      'Nobody hears who the Comet is.',
      'A Sinful Villager is announced as Evil. A Traveler is Neutral.',
      'It is announced even if you or that player died in the night.',
      'What counts is their alignment when you visited, not at dawn.',
      'If you are feared or Drunk, the Storyteller picks what is announced, and your ability is spent.',
      'If Vayu sends your visit to somebody else, that player is the one named.',
    ],
  },
  polestar: {
    when: 'Once per game, by day, as a declaration, before the votes are closed.',
    choice: 'Another living player. This is not a visit.',
    does: 'If your declaration is true, they cannot be executed today.',
    rulings: [
      'If they end the day with the most votes, nobody is executed.',
      'It stops an execution and nothing else. They can still die today in any other way.',
      'Your ability is spent when you declare, even if nobody votes for them.',
      'If you are Drunk, or the Solar Eclipse visited you in the night, your declaration fails and your ability is spent.',
    ],
  },
  priest: {
    when: 'Once per game, on any night after the first. You may pass to keep it.',
    choice: 'A player who was dead when the night began. This is a visit.',
    does: 'If they are a Villager, they return at dawn.',
    rulings: [
      'If they are not a Villager, nothing happens. Your ability is spent, and you are not told.',
      'They return as the same role with the same curse. An ability they had used stays used.',
      'They have their full votes again, and one last vote if they die again.',
      'A player who dies tonight was not dead when the night began, so you cannot choose them.',
      SPENT_BY_FEAR,
    ],
  },
  celestial: {
    when: 'By day, for as long as you are alive. You do nothing for it.',
    does: 'Other Good players do not die by day. If you are executed, the Storyteller makes one Villager Drunk.',
    rulings: [
      'You prevent an execution, a reap, the death the Solar Eclipse brings in Discovery and a Vengeful declaration.',
      'You also prevent a supernova’s other death. The Dying Star still dies.',
      'You do not protect yourself. You can be executed, reaped, or killed by the Solar Eclipse.',
      'If a reap includes you, you die and the other marked Good players live. They were still protected when it began.',
      'A Sinful Villager is Good, so you protect them. Evil players and Travelers can die by day.',
      'Nobody is told why a player did not die.',
      'You protect nobody at night. After you die, Good players can die even on that same day.',
      'The Drunk Villager is a living one without a curse. Nobody is told, not even them.',
      'Only your execution makes a Villager Drunk. A reap or the Solar Eclipse does not.',
      'If you are feared or Drunk, you protect nobody, and your execution makes nobody Drunk. The Solar Eclipse fears you on the day it kills you.',
      'On the first night Evil is told whether a Celestial is in play, but not who.',
      'You can be one of the two extra Villagers who start the game cursed.',
      'The Black Hole is not in the same game as you, unless the Storyteller allows it.',
    ],
  },
  prophet: {
    when: 'Once per game, on any night. You may pass to keep it.',
    choice: 'Three different Villager roles, never your own.',
    does: 'If a player has at least one of them, you learn one of the roles and who has it.',
    rulings: [
      'You visit nobody.',
      'If you are right about more than one, the Storyteller picks which you learn.',
      'You are not told how many were right.',
      'A dead player still has their role. A player who left the table does not.',
      'A Fractured player counts only as the role they were dealt.',
      'If none is right, you are told so, and your ability is spent.',
      'If you are feared or Drunk, what you learn may be false, and your ability is spent.',
    ],
  },
  quasar: {
    when: 'Once per game, on any night, after every visit. You may pass to keep it.',
    does: 'You learn who each player visited tonight, and who visited nobody.',
    rulings: [
      NOBODY,
      'You learn names, not roles or what a visit did.',
      'If Vayu sent a visit to somebody else, you see where it landed.',
      'A visit by a feared player shows like any other.',
      'If you are feared or Drunk, the list may be false, and your ability is spent.',
    ],
  },
  gravedigger: {
    when: 'Once per game, on any night after the first. You may pass to keep it.',
    choice: 'A player who was dead when the night began. This is a visit.',
    does: 'If they are a Villager whose ability can be taken over, it is yours from the next dawn.',
    rulings: [
      PASSED_ON,
      'If they are anybody else, you gain nothing, and your ability is spent. You are told only whom you chose, and at dawn no ability is added.',
      'If they had used an ability that works once per game, it stays used.',
      'You are still the Gravedigger, with your own curse and your own team.',
      'With the Astrologist’s ability you start a list of your own, so you can learn a role that they had learned.',
      SPENT_BY_FEAR,
    ],
  },
  starcrossed: {
    when: 'You learn your lover on the first night. The rest works for the whole game.',
    choice: 'You choose nobody. The Storyteller picks another Villager.',
    does: 'You cannot die while your lover is alive. When they die, you gain their ability from the next dawn.',
    rulings: [
      'Your lover is not told.',
      'Nothing kills you while they live: no execution, no kill at night, no reap and no declaration.',
      'If you are both killed in the same night, or by the same reap, only your lover dies. It does not matter who was attacked first.',
      'After they die, you can die like anybody else, even on the same day.',
      PASSED_ON,
      'If their ability cannot be taken over, you are told that you gain nothing.',
      'If they had used an ability that works once per game, it stays used.',
      'If your lover leaves the table, they count as dead.',
      'If your lover is brought back, they no longer protect you.',
      'If you are Drunk or feared, you can die while they live. If you are Drunk or feared as they die, what you gain never works, and you are not told.',
    ],
  },
  amaterasu: {
    when: 'Once per game, in any part of the day.',
    does: 'The coming night is skipped, and the next day begins at once.',
    rulings: [
      'You do this in secret. It is not a declaration, and only the Storyteller learns that it was you.',
      'Nobody chooses, visits, learns or dies in a skipped night. Everybody reads “The night passes in a moment.”',
      'It still counts as a night, so the day’s number goes up.',
      'A player who was due to return at dawn returns at this one.',
      'A Night Rite is not played. The Oracle’s questions and a Loki’s choice wait for the next night.',
      'An execution that was already decided still happens. If it is yours, the night is skipped all the same.',
      'If you are Drunk, or the Solar Eclipse visited you in the night, your ability is spent and the night is played.',
    ],
  },
  redtulip: {
    when: 'When the Horror’s ability kills you, by night or by day.',
    choice: 'One of the curses you learn.',
    does: 'You learn which curses living Villagers have, and the one you choose is broken.',
    rulings: [
      'A reap, the Solar Eclipse and a Dreameater’s guess count, and so does a Wukong who uses one of them on you.',
      'An execution, a Vengeful declaration and a supernova do not.',
      'If you die by day, you choose at once. If you die at night, you choose from dawn.',
      'You can choose until the next dawn. After that the choice is gone.',
      'Each curse is named once, and never who has it. If two Villagers have the same curse, the Storyteller picks whose is broken.',
      'A Villager whom the Black Hole made Sinful counts, and you can break that too.',
      'Nobody is told that a curse was broken, or by whom.',
      'If no living Villager is cursed, you are told so.',
      'If the Solar Eclipse kills you, its own fear does not stop you.',
      'If you are Drunk or feared by anything else, the list may be false and no curse is broken.',
      'It works once, even if you are brought back and killed again.',
    ],
  },
  aurora: {
    when: 'By day, when you are executed.',
    does: 'Everybody hears how many Evil players voted yes on your execution.',
    rulings: [
      'They also hear that you were the Aurora.',
      'A Sinful Villager counts as Evil. A Traveler does not.',
      'An Evil player’s ghost vote counts. A no does not.',
      'If you are executed without a vote, the number is 0.',
      'Any other death announces nothing, and so does an execution you live through.',
      'If you are brought back and executed again, it is announced again.',
      'If you are Drunk or feared, the Storyteller picks the number.',
    ],
  },
  loki: {
    when: 'You see roles as soon as a death is announced. You choose on Night 3.',
    choice: 'A player who was dead when the night began. This is a visit.',
    does: 'At dawn you become their role, with its team, its ability and its way to win.',
    rulings: [
      'You see the role each dead player was dealt, but not their curse.',
      'You must choose. You cannot stay Loki if somebody is dead.',
      'If nobody is dead on Night 3, you become the role of the first player who dies after that night began. You change at the dawn after their death.',
      'Nothing they used comes with the role: their abilities are new again. Their marks and their curse stay behind.',
      'What the role learns or chooses at the start of the game comes on your next night.',
      'If you become Evil with 7 or more players at the start, you and the other Evil players learn each other.',
      'You cannot win as Loki. If you die before you change, you do not win.',
      'If you are feared as you choose, you stay Loki, you are not told, and you choose again on the next night.',
      'If you are dead, you do not see the roles of players who die after you.',
      'If Night 3 is skipped because of Amaterasu, you choose on the next night that is played.',
    ],
  },
  vayu: {
    when: 'Every night, after everybody else has chosen.',
    choice:
      'For each visitor, another living player to send them to, or nobody. You visit nobody.',
    does: 'You learn who is visiting you. A visitor you send away visits the other player instead.',
    rulings: [
      'You learn names, not roles.',
      'You cannot send a visitor to themselves, or to a player they already visit.',
      'What the visit does happens where it lands. A Shinigami’s mark, for example, is on the new player.',
      'Neither the visitor nor the new player is told. The visitor’s page still names you.',
      'A visit that is sent on can be feared by Phobos where it lands.',
      'If Phobos visits you and you send them on, they sit on the new player.',
      'You cannot send on a mark that was placed without a visit, or the Black Hole’s choice. They are not visits, and you do not learn of them.',
      'If you are feared or Drunk, the names may be false and nobody is sent on.',
      'You win if you are alive when Day 4 begins, or Day 5 if 11 or more players started. Deaths of the night before are settled first.',
      'Once you have won, you keep it, even if you die later.',
      'Fear does not stop you from winning.',
      'A night that the Amaterasu skips still counts, so your day comes sooner.',
    ],
  },
  isis: {
    when: 'Whenever a player dies, until 3 have been revived.',
    choice: 'You choose nobody.',
    does: 'They return at the next dawn. You win once all 3 are alive at the same time.',
    rulings: [
      'It works for every team, by day and by night, but never for the Horror or for you.',
      'They return as the same role with the same curse. Nobody is told that it was you.',
      'If more players die at once than you have left, the Storyteller picks who returns.',
      'If you die, everybody you revived dies with you at once. What prevents a death protects them from this too.',
      'A player who is still waiting to return stays dead if you die first.',
      'If one of the 3 dies again, they stay dead, and you can no longer win unless something else brings them back.',
      'If you are feared when a player dies, they stay dead and do not count as one of the 3. If you are feared when you die, nobody dies with you.',
      'If a Priest revives the same player for the same dawn, they return once and still count.',
      'Once you have won, you keep it.',
      'The Shinigami can mark the players you revived without a visit.',
    ],
  },
  wukong: {
    when: 'Every night. You can also use one ability you hold each night, and one each day.',
    choice: ANYONE_ELSE,
    does: 'You gain their ability and one extra life. You win if you name the role of every other player.',
    rulings: [
      'Astronaut, Astrologist, Stargazer, Insomniac, Halo, Oracle, Constellation, Prophet and Quasar: you learn what they would learn, once, tonight.',
      'Comet, Sunlight, Priest, Gravedigger, Amaterasu, Astrophage, Phobos, Necromancer, Dying Star, Shinigami, Solar Eclipse and Dreameater: you hold their ability and use it later. If it works once per game, you can use it once each time you gain it.',
      'Celestial, Star-crossed, Red Tulip, Aurora, Black Hole, Loki, Vayu and Isis: you gain no ability and no life. You are told so.',
      'An ability you hold can be used from the day after you gained it.',
      'At night you visit or use an ability you hold, not both. A visit to a player who only lets you learn leaves that use free, so then you do both.',
      'If your visit gives you an ability to hold, or nothing, the ability you chose to use tonight is not used and not spent.',
      'Each extra life prevents one death, by day or by night, whatever would kill you. Extra lives add up, and one you gain tonight works tonight.',
      'Your marks are your own. Your reap kills only them, and the Shinigami’s reap kills only theirs.',
      'If you use the Dreameater’s ability, your wrong guesses are counted for you, and the third kills you.',
      'If you are feared or Drunk, your visit gives you nothing that works, and you are not told.',
      'A Fractured player gives you the role they have tonight.',
      'You can name every role as often as you like, by day and by night, while you are alive. You are told only whether all of them are right.',
      'Your list covers the dead too. A player counts as the role they were dealt.',
      'Once you have won, you keep it, even if you die later.',
    ],
  },
  astrophage: {
    when: 'Once per game, in any part of the day.',
    does: 'The day ends at once, and night falls.',
    rulings: [
      'You do this in secret. Everybody hears “The day ends early.”, but not from whom. The night begins when the Storyteller is ready.',
      FEW_LEFT,
      'Nominations and votes stop at once.',
      'An execution that was already decided still happens.',
      'If you do it in Discovery, the player the Solar Eclipse visited dies first.',
      'If you are feared by day, nothing happens and your ability is spent. Only the fear from the Solar Eclipse lasts into the day.',
      'If the Amaterasu has skipped the coming night, the next day begins at once.',
    ],
  },
  blackhole: {
    when: 'The first night, before anybody learns anything.',
    choice:
      'Another living player. At a Plus table, 2 different ones. This is not a visit.',
    does: 'If they are a Villager, they are Sinful while you are alive.',
    rulings: [
      'You are told only whom you chose. If they are not a Villager, nothing happens, and you do not choose again.',
      'They are not told that they are Sinful.',
      'They still win with Good, and their own ability works.',
      'If you die, they are no longer Sinful. If you are brought back, they are Sinful again.',
      'If you are feared, they are not Sinful until the fear ends.',
      'A Villager who has another curse has both. Their own curse still works.',
      'Nobody who learns of visits learns of your choice, and Vayu cannot send it on.',
      'You are not in the same game as the Celestial, unless the Storyteller allows it.',
      'If the Red Tulip breaks the curse, that Villager is no longer Sinful, even while you are alive.',
    ],
  },
  phobos: {
    when: 'Every night, before every other visit.',
    choice: ANYONE_ELSE,
    does: 'Everybody else who visits that player tonight is feared until dawn.',
    rulings: [
      'Your own team is feared too. If the Horror visits that player, their mark or kill fails.',
      'The player you visit is not feared, not even a Halo who visits themselves.',
      'The visitors are not told. They still visit, and those who learn of visits still see them.',
      'An ability that visits nobody is not touched.',
      'If Vayu sends a visit to that player, the visitor is feared. If Vayu sends it away, they are not.',
      'If Vayu sends you on, you sit on the player they send you to.',
      'If the Dreameater makes one guess about that player, all their guesses that night fail.',
      'If you are feared, nobody is feared by you, and you are not told.',
      'The fear ends at dawn. By day their abilities work again.',
    ],
  },
  necromancer: {
    when: 'Once per game, on any night after the first. You may pass to keep it.',
    choice: 'A player who was dead when the night began. This is a visit.',
    does: 'If they are a Haunt, they return at dawn.',
    rulings: [
      'If they are not a Haunt, nothing happens. Your ability is spent, and you are not told.',
      'They return as the same role. An ability they had used stays used.',
      'The Horror cannot be brought back. The game ends when it dies.',
      'The Shinigami can mark the Haunt without a visit, because they were revived.',
      'If you are feared, your ability is still spent, and nobody returns.',
    ],
  },
  dyingstar: {
    when: 'Once per game, by day, as a declaration.',
    choice: 'Another living player. This is not a visit.',
    does: 'If your declaration is true, you and that player both die at once.',
    rulings: [
      FEW_LEFT,
      'Neither death is an execution. Somebody can still be executed that day.',
      'If something keeps that player alive, such as the Celestial, only you die.',
      'If either of you was nominated, that vote is over, and nobody takes their place.',
      'Both deaths count together when the game checks who has won.',
      'If you are feared, everybody hears “Nothing happens.”, and your ability is spent.',
      'A supernova is neither an execution nor a kill by the Horror, so the Red Tulip and the Aurora gain nothing from it.',
    ],
  },
  grimreaper: {
    when: 'You mark every night. You reap in any part of the day, as often as you like.',
    choice: 'Another living player you have not marked. This is a visit.',
    does: 'They are marked from dawn. When you reap, every marked player dies.',
    rulings: [
      'With 7 or fewer players at the start, your first visit is on Night 2.',
      'Nobody is told that they are marked.',
      'You do this in secret. Everybody hears who died, but not why.',
      'A mark stays until you reap or that player dies.',
      'Your page names the players you chose. It does not tell you that a mark failed.',
      'You may also mark any living player who has been brought back. That is not a visit, and you can do it as well as your visit or instead of it.',
      'If you are feared at night, your mark fails. If you are feared by day, the reap kills nobody and every mark is gone.',
      'If the Celestial is alive, a marked Good player lives through the reap. Their mark is gone.',
      'If Vayu sends your visit to somebody else, that player is marked. Your page still says Vayu.',
      'A reap is not an execution. Somebody can still be executed that day.',
      'If the Star-crossed and their lover are both marked, only the lover dies.',
    ],
  },
  solareclipse: {
    when: 'Every night, before anybody learns anything.',
    choice: ANYONE_ELSE,
    does: 'They are feared at once, and die during the next Discovery.',
    rulings: [
      'With 7 or fewer players at the start, your first visit is on Night 2.',
      'The fear lasts through the morning, until they die. Fear does not stop a Vengeful player from declaring.',
      'Nobody is told who will die, not even the player.',
      'The Storyteller settles the death before Discovery ends, however it ends.',
      'If they have already died in the night, nothing more happens.',
      'It is a death by day and not an execution. The Celestial can prevent it, and the fear ends all the same.',
      'If the Celestial is the player you visit, they are feared and die. They protect nobody that morning.',
      'If you are feared as you visit, nobody is feared and nobody dies.',
      'If Vayu sends your visit to somebody else, that player is feared and dies.',
      'On a night that the Amaterasu skips, you visit nobody.',
    ],
  },
  dreameater: {
    when: 'Every night after the first.',
    choice:
      'Any number of other living players, or none, and a role for each. Each guess is a visit.',
    does: 'Everybody whose role you guess right dies tonight. Your third wrong guess of the game kills you, and Good wins.',
    rulings: [
      'You are told only that your guesses are recorded, not which were right.',
      'You make one guess for each player.',
      'A player counts as the role they were dealt, whatever curse or gained ability they have. A Gravedigger is still a Gravedigger.',
      'You die after the other deaths of that night, and nothing prevents it. Only a Wukong’s extra life does, when they use your ability.',
      'A right guess about a player who is protected kills nobody, but it is not a wrong guess.',
      'If you are feared, none of your guesses do anything, and wrong ones are not counted.',
      'If you make one guess about the player Phobos visits, you are feared, so all your guesses that night fail.',
      'A guess about Vayu can be sent on. It is then about the player it reaches.',
      'A Loki who has become a dead player’s role counts as that role.',
    ],
  },
};
