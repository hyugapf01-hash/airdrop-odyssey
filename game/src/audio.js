// Tiny WebAudio synth: every sound is a generated blip, so the game needs no audio files
// and makes no network request. Created lazily on the first user gesture; M toggles mute.

export function createAudio() {
  let context = null;
  let muted = false;

  function ensure() {
    if (context === null) {
      try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        context = new AudioContext();
      } catch {
        context = null;
      }
    }
    if (context !== null && context.state === 'suspended') context.resume();
    return context;
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (muted) return;
    const ctx = ensure();
    if (ctx === null) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), ctx.currentTime + dur);
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  }

  return {
    unlock() { ensure(); },
    toggleMute() { muted = !muted; return muted; },
    setMuted(value) { muted = Boolean(value); },
    get muted() { return muted; },
    shoot() { tone(720, 0.09, 'square', 0.05, 320); },
    hackerShoot() { tone(220, 0.12, 'sawtooth', 0.04, 140); },
    mine() { tone(1180, 0.1, 'triangle', 0.09, 1750); },
    pickup() { tone(980, 0.08, 'sine', 0.08, 1420); },
    fragment() { tone(660, 0.14, 'sine', 0.09, 1320); },
    explosion() { tone(160, 0.35, 'sawtooth', 0.12, 40); },
    hit() { tone(200, 0.12, 'square', 0.09, 90); },
    warp() { tone(240, 0.6, 'sine', 0.1, 1400); },
    storm() { tone(90, 0.4, 'sawtooth', 0.06, 60); },
    vault() { tone(520, 0.18, 'triangle', 0.09, 1040); },
    airdrop() {
      // A little rising arpeggio: the reward landing.
      [523, 659, 784, 1047].forEach((freq, index) => {
        setTimeout(() => tone(freq, 0.22, 'triangle', 0.09), index * 90);
      });
    },
  };
}
