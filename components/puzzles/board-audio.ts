import { playSound } from '../hub/sound.ts';

const cues = {
  'souls-soul': 'souls.soul',
  'souls-grave': 'souls.grave',
  'souls-step': 'souls.step',
  'souls-back': 'souls.back',
  'souls-cancel': 'souls.cancel',
  'souls-gap': 'puzzle.shudder',
  'souls-cross': 'puzzle.shudder',
  'souls-link': 'souls.link',
  'souls-win': 'souls.win',
  'souls-reset': 'souls.reset',
  'souls-switch': 'souls.switch',
  'seal-stone': 'seal.stone',
  'seal-step': 'seal.step',
  'seal-back': 'seal.back',
  'seal-cancel': 'seal.cancel',
  'seal-gap': 'puzzle.shudder',
  'seal-repeat': 'puzzle.shudder',
  'seal-shape': 'puzzle.shudder',
  'seal-used': 'puzzle.shudder',
  'seal-occupied': 'puzzle.shudder',
  'seal-lift': 'seal.lift',
  'seal-link': 'seal.link',
  'seal-win': 'seal.win',
  'seal-reset': 'seal.reset',
  'seal-switch': 'seal.switch',
} as const;

// Keep the moving tip audible even when several squares arrive together.
// A pair or finale has its own source and never cancels the last square.
let nextSquare = 0;
function squareStart(now: number) {
  const at = Math.max(now, nextSquare);
  nextSquare = at + 0.044;
  return at;
}

export function playCue(key: keyof typeof cues) {
  const stroke = key === 'souls-step' || key === 'souls-back';
  playSound(
    cues[key],
    undefined,
    stroke ? { startAt: squareStart } : undefined,
  );
}
