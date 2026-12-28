import assert from 'node:assert/strict';
import test from 'node:test';
import { readMessage } from '../lib/game/signals/parse.ts';
import { MIN_CONFIDENCE, type Statement } from '../lib/game/signals/types.ts';
import { labelRoles as roles } from './claims-report.ts';

// What stands beside a statement: whose words it is, and whether the speaker
// still holds it. Alex speaks.
const NAMES = ['Alex', 'Bo', 'Cyrus', 'Dana', 'Edda'];
const seat = (name: string) => 's' + (NAMES.indexOf(name) + 1);
const read = (text: string) =>
  readMessage(text, {
    speaker: 's1',
    players: NAMES.map((name, i) => ({ id: 's' + (i + 1), name })),
    roles,
  })
    .statements.filter((s) => s.confidence >= MIN_CONFIDENCE)
    .map((s) => s.statement);
const nothing = (...texts: string[]) => {
  for (const text of texts) assert.deepEqual(read(text), [], text);
};
const says = (wanted: Statement[], ...texts: string[]) => {
  for (const text of texts) assert.deepEqual(read(text), wanted, text);
};
const evil = (name: string): Statement => ({
  kind: 'accusation',
  about: seat(name),
  of: 'evil',
});
const good = (name: string): Statement => ({
  kind: 'defense',
  about: seat(name),
  of: 'evil',
});
const heard = (name: string): Statement => ({
  kind: 'hearsay',
  by: seat(name),
});
const doctor: Statement = { kind: 'self-claim', role: 'doctor' };

void test('"good" as praise, thanks or health is no defense', () => {
  nothing(
    'Bo is a good player',
    'Bo is really good',
    'wow, Bo is really good',
    "Bo, you're good!",
    "I'm very good, thanks",
    "No thanks, I'm actually good",
    'Bo and Dana are good together',
    'Bo is good at lying',
    'Bo is still good for a vote',
    'Bo is good now',
    'Bo is back. Bo is good now, wifi is fixed',
    'Bo is good. Thanks for asking',
    'How is Bo? Bo is good.',
    "Bo is good, he's on his way",
    "Bo and Dana are good, they're back online",
    "We're all good",
  );
  says([good('Bo')], 'Bo is good', 'Is Bo evil? Bo is good.', "Bo's good");
  says([good('Alex')], "I'm one of the good guys");
  says([good('Bo'), good('Dana')], 'Bo and Dana are both good');
});

void test("somebody else's words are not the speaker's", () => {
  nothing(
    "Bo's argument: Dana is evil",
    "In Bo's mind, Dana is evil",
    'For Bo, Dana is evil',
    'Bo made his case, Dana is evil',
    'Bo put it well, Dana is evil',
    'As Bo put it, Dana is evil',
    "Going by Bo's info, Dana is evil",
    'Bo has one tune: Dana is evil',
    'Bo summary: Dana is evil',
    'Bo today - Dana is evil',
    'Dana goes: Bo is evil',
    'Dana is like, Bo is evil',
    "Dana's exact words: I am the Doctor",
    'Dana came to my house and went I am the Doctor',
    'Dana just came out and said it, I am the Doctor',
    'Yesterday Bo told us he was sure, Dana is evil',
    'I was told by Bo, Dana is evil',
    'Read what Dana wrote: Bo is evil',
    "Bo is evil, at least that's Dana's view",
    "Bo is evil, in Dana's opinion",
    'Bo is evil, if you ask Dana',
    'Bo is evil - Dana, day 1',
    'Bo is evil! - said Dana',
    'Bo is evil, Dana keeps telling us',
    "Bo is evil. That's what Dana thinks.",
    'Bo is evil. Dana said that, not me.',
    'Bo is evil. Or so Dana claims.',
    "Bo is evil!!! (that's what Dana screamed)",
    '(Dana voice) Bo is evil',
    'The story goes like this: I am the Doctor',
    'So the story is, Bo is evil',
    'Dana earlier today,\nBo is evil',
    '> Bo is evil\nagreed',
  );
  says(
    [heard('Bo')],
    "Bo's claim: Dana is evil",
    "Bo's theory - Dana is evil",
    'Dana is evil according to Bo',
    'Dana is evil, per Bo',
    'Bo said "I\'m the Doctor"',
  );
  // The clause beside it can be the speaker's own.
  says([evil('Bo')], "I'm going to be honest, Bo is evil");
  says([evil('Bo')], 'I believe Dana. Bo is evil.');
  says([doctor], 'My role: I am the Doctor', "Bo, I'm the Doctor");
});

void test('what the speaker doubts, denies or no longer holds is left out', () => {
  nothing(
    'Nobody believes that Bo is evil',
    'Nobody buys it, Bo is evil',
    'It makes no sense, Bo is evil',
    "Fine I'll say what you want, Bo is evil",
    'Not once did I say it, Bo is evil',
    "I don't buy it, Bo is evil",
    'I disagree, Bo is evil',
    "Dana's lying, Bo is evil",
    'Too easy: Bo is evil',
    'I said yesterday, Bo is evil',
    'My first thought was, Bo is evil, but now I trust them',
    'At first I was sure: Bo is evil. Not anymore.',
    'Bo is evil. At least I thought so until last night',
    'Bo is evil. That was day 1. Now I trust them.',
    "Bo is evil. I don't believe it.",
    'Bo is evil. Wrong.',
    'Bo is evil. Yeah, no.',
    'Bo is evil... not buying it',
    "Bo is evil, but only in Dana's head",
    'Bo is evil, my foot',
    'Bo is evil, says who',
    "Bo isn't evil, is he",
    'Bo is not really evil',
    'In real life I am a Teacher',
  );
  says(
    [evil('Bo')],
    'Bo is evil, no doubt about it',
    "Bo is evil and I'm not joking",
    'Bo is evil. I said what I said.',
    'Bo is evil. Trust me on this.',
  );
  says([good('Bo')], 'Yesterday: Bo is evil. Today: Bo is good.');
});

void test('one possibility of several is no statement', () => {
  nothing(
    'Option 1: Bo is evil. Option 2: Dana is evil',
    'Option A, Bo is evil. Option B, Dana is evil.',
    'World 1: Bo is evil, Dana is good',
    "Bo is evil. That's one theory",
    'Bo is evil. Another option is Dana',
    'Worst case, Bo is evil',
    'Say Bo is evil. Then Dana is good.',
    'Bo is evil or Dana is evil',
    "It's 50/50 that Bo is evil",
    'The odds that Bo is evil are low',
  );
});

void test('a correction in the message replaces what it corrects', () => {
  says([evil('Dana')], 'Bo is evil. Correction: Dana is evil.');
  nothing('Bo is evil. Sorry, I meant Dana.', 'Bo is evil. I mean Dana.');
  says([{ kind: 'retraction' }], 'Bo is evil. Actually I take that back.');
  says(
    [{ kind: 'retraction' }, evil('Dana')],
    'Bo is evil. Scratch that. Dana is evil.',
  );
  says(
    [{ kind: 'retraction', about: seat('Bo') }],
    'I was wrong about Bo being evil',
  );
  nothing(
    'I was wrong about Bo being quiet',
    'I was wrong about the time, sorry',
    'I take back what Dana said',
  );
});

void test("two names and an answer need the speaker's own check", () => {
  const no: Statement = {
    kind: 'result',
    targets: [seat('Bo'), seat('Dana')],
    answer: 'no',
  };
  says([no], 'I checked Bo and Dana. No.', 'Checked Bo and Dana, no');
  says([{ ...no, night: 2 }], 'Night 2. Bo and Dana. No.', 'N2: Bo, Dana, no');
  nothing(
    'I trust Edda. Bo and Dana, no.',
    'Bo and Dana are a no',
    'Bo and Dana said no',
    'I got a no from Bo and Dana',
    'I peeked at Bo and Dana, no reaction',
    'Dana checked Bo and Cyrus. No.',
    'Edda learned one of Bo and Cyrus is the Doctor',
    'One of Bo and Dana must be the Horror',
    'The Doctor is either Bo or Dana',
  );
});

void test('a clause without a subject may be about somebody else', () => {
  nothing(
    'Dana has been weird all day, claiming Doctor',
    'Edda went quiet after that, voting yes on Bo',
    'Voting yes on Bo is a mistake',
  );
  says(
    [{ kind: 'vote-intent', about: seat('Bo'), vote: 'yes' }],
    'Voting yes on Bo',
    "I'm voting yes on Bo",
  );
});
