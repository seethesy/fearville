// How every client sends and receives voice. The trial in scripts/voice-trial
// measures these same settings.

/**
 * Speech at 24 kbit/s. Nothing is sent while a speaker is silent, and each
 * packet repeats the one before it, so a lost packet is not heard.
 */
export const SPEECH = {
  audioPreset: { maxBitrate: 24_000 },
  dtx: true,
  red: true,
};
/** The clean-up a browser applies to a microphone before it is sent. */
export const CAPTURE = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};
