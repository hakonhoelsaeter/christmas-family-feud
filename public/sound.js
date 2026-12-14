// ============================================================================
// VOLUME – tune these (0 = silent, 1 = full volume)
// ============================================================================
const MUSIC_VOLUME = 0.25; //   background music
const EFFECTS_VOLUME = 0.7; //  sound effects
const MUSIC_DUCKING = 0.4; //   music drops to this share while effects play
// ============================================================================

// Christmas sound effects, synthesized with the Web Audio API, plus background
// music from public/music/ (public domain, see CREDITS.md there).
// Browsers only allow sound after the user has clicked or pressed a key, so the
// first gesture on the page unlocks it. Muting is remembered per browser.
//
//   sfx('ding')               play a named sound now
//   sfx('jingle', { at: 0.5 }) …or 0.5 s from now
//   SOUND_NAMES               all names, for the preview page
//   startMusic()              play background music (once sound is unlocked)
//   restartMusic()            start over with Jingle Bells (then random tracks)

const PLAYLIST = [
  "/music/jingle-bells.mp3",
  "/music/we-wish-you-a-merry-christmas.mp3",
  "/music/ring-the-bells.mp3",
  "/music/carol-of-the-bells.mp3",
];

let ctx = null;
let master = null;
let noiseBuffer = null;

const read = (key) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

let muted = read("muted") === "1";

function audio() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : EFFECTS_VOLUME;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.ratio.value = 12;
  master.connect(limiter).connect(ctx.destination);
  return ctx;
}

export function unlock() {
  const c = audio();
  if (c?.state === "suspended") c.resume().then(updateMusic);
  else updateMusic();
}
for (const event of ["pointerdown", "keydown"])
  addEventListener(event, unlock, { capture: true });

export const isMuted = () => muted;
export const isLocked = () => !ctx || ctx.state !== "running";

export function setMuted(value) {
  muted = value;
  try {
    localStorage.setItem("muted", value ? "1" : "0");
  } catch {}
  if (master)
    master.gain.setTargetAtTime(
      value ? 0 : EFFECTS_VOLUME,
      ctx.currentTime,
      0.05,
    );
  updateMusic();
}

// --- Background music ---------------------------------------------------

let wantMusic = false; // only pages that call startMusic() play music
let musicOn = read("music") !== "0";
let musicEl = null;
let musicGain = null;
let track = 0; // always starts with Jingle Bells, then random tracks
let unduckTimer = null;
let musicHeld = false; // true while e.g. the finale wants the music silent

const musicLevel = () => (musicHeld ? 0 : MUSIC_VOLUME);

// Fades the music out to silence (true) until released (false), when it
// fades back in. Effects can't duck it back up in between.
export function holdMusic(on) {
  musicHeld = on;
  clearTimeout(unduckTimer);
  musicGain?.gain.setTargetAtTime(musicLevel(), ctx.currentTime, on ? 0.4 : 1.5);
}

export const isMusicOn = () => musicOn;

export function startMusic() {
  wantMusic = true;
  updateMusic();
}

export function restartMusic() {
  track = 0;
  if (musicEl) {
    musicEl.src = PLAYLIST[0];
    musicEl.currentTime = 0;
  }
  startMusic();
}

export function setMusicOn(value) {
  musicOn = value;
  try {
    localStorage.setItem("music", value ? "1" : "0");
  } catch {}
  updateMusic();
}

// Plays or pauses the music to match the settings. The <audio> element runs
// through Web Audio so its volume can dip while effects play.
function updateMusic() {
  const play = wantMusic && musicOn && !muted && ctx?.state === "running";
  if (!play) return musicEl?.pause();
  if (!musicEl) {
    musicEl = new Audio(PLAYLIST[track]);
    musicEl.preload = "auto";
    // After a track ends, a random different one follows – forever.
    musicEl.addEventListener("ended", () => {
      const others = PLAYLIST.map((_, i) => i).filter((i) => i !== track);
      track = others[Math.floor(Math.random() * others.length)];
      musicEl.src = PLAYLIST[track];
      musicEl.play().catch(() => {});
    });
    musicGain = ctx.createGain();
    musicGain.gain.value = musicLevel();
    ctx
      .createMediaElementSource(musicEl)
      .connect(musicGain)
      .connect(ctx.destination);
  }
  musicEl.play().catch(() => {});
}

// For debugging: what the music is doing right now.
export const musicState = () => ({
  playing: Boolean(musicEl && !musicEl.paused),
  track: musicEl?.src.split("/").pop() ?? null,
  time: musicEl ? Math.round(musicEl.currentTime * 10) / 10 : 0,
  volume: musicGain ? Math.round(musicGain.gain.value * 1000) / 1000 : null,
});

// Lowers the music while an effect plays so the effect is heard clearly.
const QUIET_SOUNDS = new Set([
  "tick",
  "tock",
  "blip",
  "blipUp",
  "blipDown",
  "softDing",
]);
function duck(name) {
  if (!musicGain || musicHeld || QUIET_SOUNDS.has(name)) return;
  musicGain.gain.setTargetAtTime(
    MUSIC_VOLUME * MUSIC_DUCKING,
    ctx.currentTime,
    0.08,
  );
  clearTimeout(unduckTimer);
  unduckTimer = setTimeout(
    () => musicGain.gain.setTargetAtTime(musicLevel(), ctx.currentTime, 0.6),
    2000,
  );
}

// --- Building blocks ----------------------------------------------------

const midi = (n) => 440 * 2 ** ((n - 69) / 12);

function env(
  gain,
  t,
  { attack = 0.005, dur = 0.3, vol = 0.3, curve = "exp" } = {},
) {
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(vol, t + attack);
  if (curve === "exp") gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  else gain.gain.linearRampToValueAtTime(0.0001, t + dur);
}

// One oscillator note. `to` slides the pitch; `vibrato` is [rate Hz, depth Hz].
function tone(
  t,
  freq,
  {
    type = "sine",
    dur = 0.3,
    vol = 0.25,
    attack = 0.005,
    to,
    vibrato,
    filter,
    curve,
    out,
  } = {},
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  if (vibrato) {
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = vibrato[0];
    depth.gain.value = vibrato[1];
    lfo.connect(depth).connect(osc.frequency);
    lfo.start(t);
    lfo.stop(t + dur + 0.05);
  }
  let node = osc;
  if (filter) {
    const f = ctx.createBiquadFilter();
    f.type = filter.type ?? "lowpass";
    f.frequency.value = filter.freq;
    f.Q.value = filter.q ?? 1;
    node = node.connect(f);
  }
  node.connect(gain).connect(out ?? master);
  env(gain, t, { attack, dur, vol, curve });
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

function noise() {
  if (!noiseBuffer) {
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  src.loop = true;
  return src;
}

// Filtered noise: hits, whooshes, explosions. `sweep` moves the filter.
function hiss(
  t,
  {
    dur = 0.2,
    vol = 0.3,
    type = "bandpass",
    freq = 2000,
    q = 1,
    sweep,
    attack = 0.002,
    curve,
  } = {},
) {
  const src = noise();
  const f = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  if (sweep)
    for (const [at, hz] of sweep)
      f.frequency.exponentialRampToValueAtTime(hz, t + at);
  f.Q.value = q;
  src.connect(f).connect(gain).connect(master);
  env(gain, t, { attack, dur, vol, curve });
  src.start(t, Math.random());
  src.stop(t + dur + 0.05);
}

// A glockenspiel/handbell note: a few inharmonic partials that ring out.
function bell(t, freq, { dur = 1.4, vol = 0.18 } = {}) {
  [
    [1, 1],
    [2.76, 0.4],
    [5.4, 0.2],
    [8.9, 0.08],
  ].forEach(([ratio, amp], i) =>
    tone(t, freq * ratio, {
      dur: dur / (1 + i * 0.8),
      vol: vol * amp,
      attack: 0.002,
    }),
  );
}

// Sleigh bells: a shake of tiny metallic hits.
function sleighBells(t, dur = 1.2, vol = 0.12) {
  const hits = Math.round(dur * 14);
  for (let i = 0; i < hits; i++) {
    const at = t + (i / hits) * dur + Math.random() * 0.03;
    hiss(at, {
      dur: 0.09,
      vol: vol * (0.6 + Math.random() * 0.4),
      type: "highpass",
      freq: 6000,
    });
    tone(at, 3500 + Math.random() * 3000, { dur: 0.08, vol: vol * 0.25 });
  }
}

function kick(t, vol = 0.8) {
  tone(t, 150, { to: 40, dur: 0.4, vol });
}

function crash(t, vol = 0.35, dur = 2.2) {
  hiss(t, { dur, vol, type: "highpass", freq: 4000 });
  hiss(t, {
    dur: dur * 0.6,
    vol: vol * 0.6,
    type: "bandpass",
    freq: 9000,
    q: 0.5,
  });
}

function snare(t, vol = 0.25) {
  hiss(t, { dur: 0.12, vol, type: "bandpass", freq: 2200, q: 0.7 });
  tone(t, 190, { to: 140, dur: 0.07, vol: vol * 0.5, type: "triangle" });
}

// Brass-ish chord stab for fanfares.
function brass(t, notes, dur = 0.5, vol = 0.12) {
  for (const n of notes) {
    tone(t, midi(n), {
      type: "sawtooth",
      dur,
      vol,
      attack: 0.03,
      filter: { freq: 2400 },
      curve: "lin",
    });
    tone(t, midi(n) * 1.005, {
      type: "sawtooth",
      dur,
      vol: vol * 0.6,
      attack: 0.03,
      filter: { freq: 1800 },
      curve: "lin",
    });
  }
}

function melody(t, notes, beat, { vol = 0.2 } = {}) {
  let at = t;
  for (const [n, beats] of notes) {
    if (n) bell(at, midi(n), { dur: Math.max(0.5, beats * beat * 1.6), vol });
    at += beats * beat;
  }
  return at - t;
}

// An animal-ish voice: a buzzy tone through a vowel-like filter.
function voice(
  t,
  freq,
  { dur = 0.5, formant = 900, q = 4, vibrato, to, vol = 0.35 } = {},
) {
  tone(t, freq, {
    type: "sawtooth",
    dur,
    vol,
    attack: 0.03,
    vibrato,
    to,
    filter: { type: "bandpass", freq: formant, q },
  });
  tone(t, freq, {
    type: "sawtooth",
    dur,
    vol: vol * 0.5,
    attack: 0.03,
    vibrato,
    to,
    filter: { type: "bandpass", freq: formant * 2.4, q },
  });
}

// Jingle Bells (traditional, public domain): the start of the chorus.
const JINGLE_BELLS = [
  [76, 1],
  [76, 1],
  [76, 2],
  [76, 1],
  [76, 1],
  [76, 2],
  [76, 1],
  [79, 1],
  [72, 1.5],
  [74, 0.5],
  [76, 4],
];
const JINGLE_BELLS_2 = [
  [77, 1],
  [77, 1],
  [77, 1.5],
  [77, 0.5],
  [77, 1],
  [76, 1],
  [76, 1],
  [76, 0.5],
  [76, 0.5],
  [79, 1],
  [79, 1],
  [77, 1],
  [74, 1],
  [72, 4],
];

// --- The sounds -----------------------------------------------------------

const SOUNDS = {
  // Game events
  ding: (t) => {
    bell(t, 1568, { dur: 1.2, vol: 0.22 });
    bell(t + 0.08, 2093, { dur: 1.4, vol: 0.18 });
  },
  softDing: (t) => bell(t, 1046, { dur: 0.8, vol: 0.1 }),
  tick: (t) => {
    tone(t, 1800, {
      type: "square",
      dur: 0.03,
      vol: 0.06,
      filter: { freq: 3000 },
    });
  },
  tock: (t) =>
    tone(t, 900, {
      type: "square",
      dur: 0.05,
      vol: 0.08,
      filter: { freq: 2000 },
    }),
  gong: (t) => {
    [1, 2.01, 2.76, 4.1].forEach((r, i) =>
      tone(t, 98 * r, { dur: 3 / (1 + i * 0.5), vol: 0.22 / (1 + i) }),
    );
    hiss(t, { dur: 0.5, vol: 0.08, type: "lowpass", freq: 800 });
  },
  start: (t) => {
    sleighBells(t, 0.8, 0.1);
    [72, 76, 79, 84].forEach((n, i) =>
      bell(t + i * 0.09, midi(n), { dur: 1, vol: 0.12 }),
    );
  },
  blipUp: (t) =>
    tone(t, 880, { to: 1320, dur: 0.12, vol: 0.12, type: "triangle" }),
  blipDown: (t) =>
    tone(t, 440, { to: 260, dur: 0.16, vol: 0.12, type: "triangle" }),
  blip: (t) => tone(t, 660, { dur: 0.08, vol: 0.08, type: "triangle" }),
  coin: (t) => {
    tone(t, 988, {
      dur: 0.08,
      vol: 0.12,
      type: "square",
      filter: { freq: 4000 },
    });
    tone(t + 0.08, 1319, {
      dur: 0.35,
      vol: 0.12,
      type: "square",
      filter: { freq: 4000 },
    });
  },
  whoosh: (t) =>
    hiss(t, {
      dur: 0.7,
      vol: 0.35,
      freq: 300,
      q: 2,
      sweep: [
        [0.35, 3000],
        [0.7, 400],
      ],
      attack: 0.2,
      curve: "lin",
    }),
  tada: (t) => {
    brass(t, [72, 76, 79], 0.14, 0.1);
    brass(t + 0.16, [72, 76, 79, 84], 0.9, 0.11);
    sleighBells(t + 0.16, 0.8, 0.08);
  },
  fanfare: (t) => {
    brass(t, [67], 0.14);
    brass(t + 0.15, [67], 0.14);
    brass(t + 0.3, [67], 0.14);
    brass(t + 0.45, [72, 76], 0.5);
    brass(t + 0.95, [74, 77], 0.25);
    brass(t + 1.2, [76, 79, 84], 1.6, 0.13);
    crash(t + 1.2, 0.25);
    kick(t + 1.2);
    sleighBells(t + 1.2, 1.6, 0.1);
  },
  drumroll: (t, dur = 1.2) => {
    const hits = Math.round(dur * 28);
    for (let i = 0; i < hits; i++)
      snare(t + (i / hits) * dur, 0.05 + 0.25 * (i / hits) ** 2);
  },
  crash: (t) => {
    crash(t, 0.4);
    kick(t, 0.9);
  },
  jingle: (t) => sleighBells(t, 1.4, 0.14),
  jingleBells: (t) => {
    const len = melody(t, JINGLE_BELLS, 0.22);
    for (let i = 0; i < 8; i++) sleighBells(t + i * 0.44, 0.2, 0.08);
    melody(t + len, JINGLE_BELLS_2, 0.22);
  },
  sparkle: (t) => {
    for (let i = 0; i < 6; i++)
      bell(t + i * 0.06, midi(84 + [0, 4, 7, 12, 16, 19][i]), {
        dur: 0.6,
        vol: 0.08,
      });
  },
  // A firework bursting (plays on the explosion itself), then crackling.
  firework: (t) => {
    hiss(t, {
      dur: 1.2,
      vol: 0.35,
      type: "lowpass",
      freq: 1200,
      sweep: [[1.2, 200]],
    });
    kick(t, 0.35);
    for (let i = 0; i < 10; i++)
      hiss(t + 0.2 + Math.random() * 0.8, {
        dur: 0.04,
        vol: 0.1,
        type: "highpass",
        freq: 5000,
      });
  },

  // Answer themes
  explosion: (t) => {
    kick(t, 1);
    tone(t, 60, { to: 25, dur: 1.4, vol: 0.6 });
    hiss(t, {
      dur: 2,
      vol: 0.7,
      type: "lowpass",
      freq: 3000,
      sweep: [[1.8, 120]],
    });
    crash(t + 0.05, 0.25, 1.5);
    for (let i = 0; i < 14; i++)
      hiss(t + 0.3 + Math.random() * 1.2, {
        dur: 0.05,
        vol: 0.15,
        type: "highpass",
        freq: 3000,
      });
  },
  boom: (t) => {
    kick(t, 0.8);
    hiss(t, {
      dur: 1.2,
      vol: 0.4,
      type: "lowpass",
      freq: 900,
      sweep: [[1.1, 100]],
    });
  },
  thunder: (t) => {
    hiss(t, { dur: 0.15, vol: 0.5, type: "highpass", freq: 2000 });
    hiss(t + 0.05, {
      dur: 2.4,
      vol: 0.5,
      type: "lowpass",
      freq: 400,
      sweep: [[2.3, 60]],
      attack: 0.1,
    });
  },
  magic: (t) => {
    for (let i = 0; i < 14; i++)
      bell(
        t + i * 0.045,
        midi(72 + [0, 2, 4, 7, 9][i % 5] + 12 * Math.floor(i / 5)),
        { dur: 0.7, vol: 0.09 },
      );
    hiss(t, { dur: 1.2, vol: 0.06, type: "highpass", freq: 8000, attack: 0.3 });
  },
  scream: (t) => {
    voice(t, 620, {
      dur: 1.3,
      formant: 1100,
      q: 3,
      vibrato: [7, 30],
      to: 430,
      vol: 0.3,
    });
    voice(t, 930, {
      dur: 1.3,
      formant: 2400,
      q: 3,
      vibrato: [7, 40],
      to: 640,
      vol: 0.12,
    });
  },
  thud: (t) => {
    kick(t, 0.9);
    hiss(t, { dur: 0.25, vol: 0.3, type: "lowpass", freq: 400 });
  },
  romance: (t) => {
    [60, 64, 67, 71, 76].forEach((n, i) =>
      tone(t + i * 0.12, midi(n), { dur: 2, vol: 0.07, attack: 0.15 }),
    );
    bell(t + 0.6, midi(88), { dur: 1.5, vol: 0.08 });
  },
  train: (t) => {
    for (const at of [0, 0.85]) {
      for (const f of [466, 587, 698])
        tone(t + at, f, {
          type: "sawtooth",
          dur: 0.7,
          vol: 0.05,
          attack: 0.08,
          vibrato: [5, 4],
          filter: { freq: 1800 },
          curve: "lin",
        });
    }
    for (let i = 0; i < 10; i++)
      hiss(t + 1.6 + i * 0.16, {
        dur: 0.1,
        vol: 0.2 - i * 0.012,
        type: "bandpass",
        freq: 900,
        q: 1,
      });
  },
  engine: (t) => {
    tone(t, 55, {
      to: 240,
      dur: 1.6,
      vol: 0.18,
      type: "sawtooth",
      vibrato: [30, 8],
      filter: { freq: 900 },
      attack: 0.1,
      curve: "lin",
    });
    tone(t + 1.6, 240, {
      to: 120,
      dur: 0.6,
      vol: 0.12,
      type: "sawtooth",
      filter: { freq: 700 },
      curve: "lin",
    });
  },
  buzz: (t) => {
    for (let i = 0; i < 4; i++)
      tone(t + i * 0.18, 60, {
        type: "square",
        dur: 0.1,
        vol: 0.12,
        filter: { freq: 900 },
      });
  },
  ghost: (t) => {
    tone(t, 330, {
      to: 520,
      dur: 1.2,
      vol: 0.12,
      vibrato: [5, 12],
      attack: 0.3,
      curve: "lin",
    });
    tone(t + 1.1, 520, {
      to: 260,
      dur: 1.3,
      vol: 0.1,
      vibrato: [5, 12],
      curve: "lin",
    });
    hiss(t, {
      dur: 2.2,
      vol: 0.05,
      type: "bandpass",
      freq: 600,
      q: 2,
      attack: 0.6,
      curve: "lin",
    });
  },
  heavenly: (t) => {
    [72, 76, 79, 84].forEach((n) => {
      tone(t, midi(n), {
        dur: 2.2,
        vol: 0.06,
        attack: 0.4,
        vibrato: [5, 2],
        curve: "lin",
      });
      tone(t, midi(n) * 1.003, {
        dur: 2.2,
        vol: 0.05,
        attack: 0.4,
        curve: "lin",
      });
    });
  },
  bubbles: (t) => {
    for (let i = 0; i < 12; i++) {
      const f = 300 + Math.random() * 500;
      tone(t + Math.random() * 1.2, f, { to: f * 2.2, dur: 0.07, vol: 0.12 });
    }
  },
  fizz: (t) => {
    tone(t, 300, { to: 2400, dur: 0.12, vol: 0.12 }); // the cap
    hiss(t + 0.05, {
      dur: 1.6,
      vol: 0.12,
      type: "highpass",
      freq: 5000,
      curve: "lin",
    });
    SOUNDS.bubbles(t + 0.2);
  },
  pop: (t) => tone(t, 700, { to: 140, dur: 0.08, vol: 0.25 }),
  boing: (t) =>
    tone(t, 180, {
      to: 520,
      dur: 0.5,
      vol: 0.2,
      type: "triangle",
      vibrato: [16, 40],
    }),
  crackle: (t) => {
    for (let i = 0; i < 24; i++)
      hiss(t + Math.random() * 1, {
        dur: 0.03,
        vol: 0.2 + Math.random() * 0.2,
        type: "highpass",
        freq: 2500,
      });
  },
  sizzle: (t) =>
    hiss(t, {
      dur: 1.4,
      vol: 0.12,
      type: "highpass",
      freq: 4000,
      attack: 0.05,
      curve: "lin",
    }),
  baa: (t) => voice(t, 210, { dur: 0.8, formant: 850, vibrato: [18, 14] }),
  quack: (t) => {
    voice(t, 320, { dur: 0.16, formant: 1300, q: 7, to: 250 });
    voice(t + 0.22, 320, { dur: 0.18, formant: 1300, q: 7, to: 240 });
  },
  oink: (t) => {
    voice(t, 110, { dur: 0.22, formant: 600, q: 5, to: 150, vol: 0.4 });
    voice(t + 0.28, 120, { dur: 0.25, formant: 600, q: 5, to: 95, vol: 0.4 });
  },
  gobble: (t) =>
    voice(t, 340, { dur: 0.7, formant: 1000, q: 4, vibrato: [24, 90] }),
  cluck: (t) => {
    for (let i = 0; i < 4; i++)
      voice(t + i * 0.16, 520, {
        dur: 0.08,
        formant: 1400,
        q: 6,
        to: 400,
        vol: 0.3,
      });
  },
  tweet: (t) => {
    for (let i = 0; i < 4; i++)
      tone(t + i * 0.13, 3200, { to: 4300, dur: 0.08, vol: 0.08 });
  },
  clipclop: (t) => {
    for (let i = 0; i < 8; i++)
      tone(t + i * 0.18 + (i % 2) * 0.03, i % 2 ? 700 : 900, {
        type: "square",
        dur: 0.04,
        vol: 0.12,
        filter: { freq: 1500 },
      });
  },
  clink: (t) => {
    bell(t, 2637, { dur: 0.9, vol: 0.14 });
    bell(t + 0.12, 3136, { dur: 1.1, vol: 0.12 });
  },
  clock: (t) => {
    for (let i = 0; i < 6; i++) SOUNDS[i % 2 ? "tock" : "tick"](t + i * 0.25);
    bell(t + 1.5, midi(79), { dur: 1.2, vol: 0.15 });
  },
  candle: (t) =>
    [79, 84, 88, 91].forEach((n, i) =>
      bell(t + i * 0.25, midi(n), { dur: 1.2, vol: 0.1 }),
    ),
  page: (t) =>
    hiss(t, {
      dur: 0.25,
      vol: 0.15,
      freq: 3000,
      q: 0.8,
      sweep: [[0.25, 6000]],
    }),
};

export const SOUND_NAMES = Object.keys(SOUNDS);

export function sfx(name, { at = 0, ...args } = {}) {
  if (muted || !SOUNDS[name]) return;
  const c = audio();
  if (!c || c.state !== "running") return;
  duck(name);
  try {
    SOUNDS[name](c.currentTime + 0.02 + at, ...Object.values(args));
  } catch (err) {
    console.warn("Lyd feilet:", name, err);
  }
}
