import { TUTORIALS } from '../tutorials/content.ts';
import { GLOSSARY } from '../game/glossary.ts';
import { ALL_ROLES } from '../game/types/roles.ts';
import { ROLE_TIPS } from '../game/role-tips.ts';
// Official text, each under a stable key. The content catalogs keep their own
// words and are registered here; the labels at the end live here alone. The
// engine works from ids, so wording never changes a rule.
const tutorialText: Record<string, string> = {};
for (const t of TUTORIALS) {
  tutorialText['tutorial.' + t.id + '.title'] = t.title;
  tutorialText['tutorial.' + t.id + '.summary'] = t.summary;
  t.steps.forEach((step, i) => {
    for (const field of ['title', 'body'] as const) {
      tutorialText[`tutorial.${t.id}.${i}.${field}`] = step[field];
      if (step.ios?.[field])
        tutorialText[`tutorial.${t.id}.${i}.ios.${field}`] = step.ios[field]!;
      if (step.noRite)
        tutorialText[`tutorial.${t.id}.${i}.noRite.${field}`] =
          step.noRite[field] ?? step[field];
    }
  });
}
const glossaryText: Record<string, string> = {};
for (const g of GLOSSARY) {
  glossaryText[`glossary.${g.id}.term`] = g.term;
  glossaryText[`glossary.${g.id}.definition`] = g.definition;
  if (g.example) glossaryText[`glossary.${g.id}.example`] = g.example;
}
const roleText: Record<string, string> = {};
for (const r of ALL_ROLES) {
  roleText[`role.${r.id}.name`] = r.name;
  roleText[`role.${r.id}.ability`] = r.description;
}
for (const [script, roles] of Object.entries(ROLE_TIPS))
  for (const [roleId, tips] of Object.entries(roles))
    tips.forEach((tip, i) => (roleText[`tips.${script}.${roleId}.${i}`] = tip));
export const UI_TEXT: Record<string, string> = {
  ...tutorialText,
  ...glossaryText,
  ...roleText,
  'wallet.title': 'Your trust',
  'wallet.balance': '{amount} trust',
  'wallet.guest': 'Sign in to earn trust.',
  'wallet.filter': 'Transaction type',
  'wallet.all': 'All transactions',
  'wallet.earned': 'Earned',
  'wallet.spent': 'Spent',
  'wallet.purchased': 'Purchased',
  'wallet.error': 'Could not load your trust history. Please try again.',
  'wallet.empty': 'No transactions yet.',
  'wallet.more': 'Load more',
  'wallet.finish': 'Finished a game',
  'wallet.win': 'Won a game',
  'wallet.rating': 'Storyteller rating bonus',
  'wallet.purchase': 'Purchased {amount} trust',
  'wallet.cosmetic': 'Bought {item}',
  'wallet.item': 'a cosmetic',
  'wallet.adjustment': 'Balance adjustment',
  'wallet.credit': 'Received {amount} trust',
  'wallet.debit': 'Deducted {amount} trust',
  'wallet.after': 'Balance after: {amount} trust',
  'shop.title': 'The shop',
  'shop.soon':
    'New cosmetics are coming soon. Your existing cosmetics remain free.',
  'home.join': 'Join game',
  'home.create': 'Host a Table',
  'home.sandbox': 'Sandbox',
  'home.puzzles': 'Puzzle Room',
  'lobby.name': 'Your name at the table',
  'lobby.code': 'Enter A Code',
  'lobby.codeHint': 'Enter the 6-digit code from your Storyteller.',
  'lobby.tab': 'Lobby',
  'lobby.players': '{count} players',
  'flow.tab': 'Game',
  'nav.play': 'Play',
  'nav.puzzles': 'Puzzles',
  'nav.social': 'Social',
  'nav.rules': 'Rules',
  'nav.profile': 'Profile',
} satisfies Record<string, string>;
export type TextKey = keyof typeof UI_TEXT;

/** The words of a key. `fallback` covers a key the registry does not have. */
export function uiText(key: string, fallback = ''): string {
  return Object.hasOwn(UI_TEXT, key) ? UI_TEXT[key] : fallback;
}

/** A label, with its `{placeholders}` filled in. */
export function labelText(
  key: TextKey,
  values?: Record<string, string | number>,
): string {
  return formatText(uiText(key), values);
}

/** Long content is markdown (links, glossary links, lists); labels are plain. */
export function textFormat(key: string): 'markdown' | 'plain' {
  return /^tutorial\..+\.(body|summary)$|^glossary\..+\.(definition|example)$|^tips\./.test(
    key,
  )
    ? 'markdown'
    : 'plain';
}

/** Glossary id for a term name or id, case-insensitive. */
export function glossaryId(term: string) {
  const t = term.trim().toLowerCase();
  return GLOSSARY.find((g) => g.id === t || g.term.toLowerCase() === t)?.id;
}

export function formatText(
  value: string,
  values: Record<string, string | number> = {},
) {
  return value.replace(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g, (match, name) =>
    Object.hasOwn(values, name) ? String(values[name]) : match,
  );
}
