import { pourSound, type PourLevel } from '../../lib/rite/pour-sound.ts';
import { playSound, type SoundHandle } from '../hub/sound.ts';

// The laboratory board's sounds, on the device whose player pours. The board
// says when: `pour` as the stream starts, `fill` as a full vial's cork goes
// in. The pour that solves the board plays the solved sound instead of
// `fill`, and a vial that is already full when the board opens plays nothing.

export type PourSounds = {
  /** Sound a pour. A pour still sounding fades out, so pours never pile up. */
  pour(level: PourLevel): void;
  /** Sound a vial locking. */
  fill(): void;
  /** Fade out whatever still sounds (the board closes, or is reset). */
  stop(): void;
};

export function createPourSounds(play: typeof playSound = playSound) {
  let pouring: SoundHandle | undefined;
  let filling: SoundHandle | undefined;
  const sounds: PourSounds = {
    pour(level) {
      pouring?.stop();
      pouring = play('rite.move.lab', undefined, pourSound(level));
    },
    fill() {
      filling?.stop();
      filling = play('rite.fill.lab');
    },
    stop() {
      pouring?.stop();
      filling?.stop();
      pouring = filling = undefined;
    },
  };
  return sounds;
}
