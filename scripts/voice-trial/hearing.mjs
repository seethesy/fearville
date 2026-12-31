/**
 * Runs in a page of the app before the app does (./table.mjs). It gives the
 * page a microphone that is one steady tone, and reads which tones come out of
 * the page's own players, so it sees what a person at that phone would hear.
 */
export function hearing(frequency) {
  const audio = new AudioContext({ sampleRate: 48_000 });
  const ear = audio.createAnalyser();
  ear.fftSize = 16_384;
  ear.smoothingTimeConstant = 0;
  const playing = new Map();
  const opened = [];
  // Follows the page's players as they come, go, pause and change volume.
  setInterval(() => {
    const now = new Set(
      [...document.querySelectorAll('audio')].filter(
        (x) => x.srcObject && !x.paused && !x.muted && x.volume > 0,
      ),
    );
    for (const [player, source] of playing)
      if (!now.has(player)) {
        source.disconnect();
        playing.delete(player);
      }
    for (const player of now)
      if (!playing.has(player)) {
        const source = audio.createMediaStreamSource(player.srcObject);
        source.connect(ear);
        playing.set(player, source);
      }
  }, 25);
  if (navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async () => {
      await audio.resume();
      const from = audio.createOscillator();
      const level = audio.createGain();
      level.gain.value = 0.15;
      from.frequency.value = frequency;
      const to = audio.createMediaStreamDestination();
      from.connect(level).connect(to);
      from.start();
      opened.push(...to.stream.getAudioTracks());
      return to.stream;
    };
  window.hearing = {
    /** How many microphones are open now. */
    mics: () => opened.filter((x) => x.readyState === 'live').length,
    async hears(tones) {
      await audio.resume();
      const bins = new Float32Array(ear.frequencyBinCount);
      ear.getFloatFrequencyData(bins);
      const width = audio.sampleRate / ear.fftSize;
      // The same line between a tone and its neighbours as in ./page.js.
      return tones.filter((tone) => {
        const at = Math.round(tone / width);
        return Math.max(...bins.slice(at - 3, at + 4)) > -45;
      });
    },
  };
}
