// Answer reveal animations: each known answer gets its own little show when
// its tile flips on the big screen. Unknown answers get a generic sparkle.
//
// An effect is a set of emojis plus steps that run together:
//   burst  – emojis fly out from the tile        [count]
//   rain   – emojis fall over the whole screen   [count]
//   rise   – emojis float up from the bottom     [count]
//   cross  – one big emoji travels across        emoji
//   pop    – big emoji + caption in the middle   emoji, text
//   flash  – the screen flashes                  [color]
//   flicker– the screen flickers like bad lights
//   shake  – the screen shakes
import { reducedMotion } from './common.js';
import { sfx } from './sound.js';

const S = (emojis, ...steps) => ({ emojis: emojis.split(' '), steps });

const EFFECTS = {
  // Julebrus
  'Brun julebrus': S('🫧 🥤', ['rise', 32], ['pop', '🥤', 'Klassikeren!']),
  'Rød julebrus': S('🫧 🍓', ['rise', 32], ['pop', '🥤', 'Rødt er rett!']),

  // Julefilmer
  'The Holiday': S('💕 🏡 ❄️', ['rain'], ['pop', '💕', 'Romantikk!']),
  'Hjemme alene / Home Alone': S('🎨 🪤 🏠', ['burst'], ['shake'], ['pop', '😱', 'AAAAAH!']),
  'Love Actually': S('💌 ❤️', ['rain'], ['pop', '💌', 'Love, actually!']),
  'Die Hard': S('💥 🔥 💥 🪟', ['flash'], ['shake'], ['burst', 44], ['pop', '💥', 'Yippee-ki-yay!']),
  'Harry Potter': S('⚡ ✨ 🪄', ['flash', '#d6e6ff'], ['burst', 30], ['pop', '⚡', 'Wingardium Leviosa!']),
  Klaus: S('✉️ 🎁', ['rain'], ['cross', '🛷'], ['pop', '✉️', 'Et brev til julenissen!']),
  'Tre nøtter til Askepott': S('🌰', ['rain', 24], ['pop', '👠', 'Tre nøtter!']),
  'Flåklypa Grand Prix': S('💨 🏁', ['cross', '🏎️'], ['burst'], ['pop', '🏁', 'Brrrrrm!']),
  'Hjelp, det er juleferie!': S('💡 🎄 ⚡', ['flicker'], ['burst'], ['pop', '💡', 'Lys på!']),
  Elf: S('🧝 🍬 🍭', ['burst', 30], ['pop', '🧝', 'Santa! I know him!']),
  'A Christmas Carol (inkl. Disney-versjoner)': S('👻 🕯️', ['rise'], ['pop', '👻', 'Bah, humbug!']),
  Polarekspressen: S('❄️ 🔔', ['cross', '🚂'], ['rain'], ['pop', '🔔', 'All aboard!']),

  // Julegave til mor
  'En opplevelse (sammen)': S('🎟️ ✈️ 🎭', ['burst'], ['pop', '🎟️', 'Opplevelser!']),
  'Snille barn': S('😇 💛', ['rise'], ['pop', '😇', 'Snille barn!']),
  'Noe hjemmelaget / håndlaget': S('✂️ 🧵 🎨 🖍️', ['burst'], ['pop', '🖍️', 'Laget med kjærlighet']),
  'Spa / hudpleie / velvære': S('🫧 🧴 🛁', ['rise'], ['pop', '🛁', 'Aaahh …']),
  'Klær / sokker / tøfler': S('🧦', ['rain', 40], ['pop', '🧦', 'Sokker!']),
  Hjemmestrikket: S('🧶', ['rain'], ['pop', '🧶', 'Strikk!']),
  'Det hun ønsker seg': S('🎁 📝', ['burst'], ['pop', '📝', 'Ønskelista!']),
  'En god bok': S('📚 📖', ['burst'], ['pop', '📖', 'God lesning!']),
  'Kjærlighet / en klem': S('❤️ 🤗 💕', ['rise', 40], ['pop', '🤗', 'Klem!']),
  'Tid sammen / kvalitetstid': S('⏰ 💛', ['burst'], ['pop', '👨‍👩‍👧', 'Tid sammen']),

  // Julaften
  Ribbe: S('🐷 🔥', ['shake'], ['burst'], ['pop', '🐷', 'KNASK!']),
  Pinnekjøtt: S('🐑', ['cross', '🐑'], ['pop', '🐑', 'Bææ!']),
  'Vegetar (nøttestek, vegisterkaker o.l.)': S('🥕 🥦 🌰', ['rain'], ['pop', '🥦', 'Grønt!']),
  Medisterkaker: S('🍖', ['burst'], ['pop', '🍖', 'Medister!']),
  Kalkun: S('🦃', ['cross', '🦃'], ['pop', '🦃', 'Gobble gobble!']),
  Julepølse: S('🌭', ['rain'], ['pop', '🌭', 'Pølse!']),
  'Torsk / fisk': S('🫧', ['cross', '🐟'], ['rise']),
  'Svensk julebord / julskinka': S('🇸🇪 🍖 🥂', ['burst'], ['pop', '🇸🇪', 'Skål!']),
  Reinsdyr: S('❄️', ['cross', '🦌'], ['rain']),
  Ryper: S('🐦 🪶', ['burst'], ['cross', '🐦']),
  'Elg / hjort': S('🌲', ['cross', '🦌'], ['burst']),
  And: S('🦆', ['cross', '🦆'], ['pop', '🦆', 'Kvakk!']),
  Lutefisk: S('🐟 🤢', ['shake'], ['burst'], ['pop', '🤢', 'Modig!']),
  Kylling: S('🐔 🐣', ['cross', '🐔'], ['pop', '🐔', 'Klukk klukk!']),

  // 7 slag
  Smultringer: S('🍩', ['rain', 40], ['pop', '🍩', 'Smultring!']),
  Krumkaker: S('🍦', ['burst'], ['pop', '🍦', 'Krumkake!']),
  Sirupsnipper: S('🍪', ['rain'], ['pop', '🍪', 'Sirupsnipp!']),
  Berlinerkranser: S('🥨', ['burst'], ['pop', '🥨', 'Berlinerkrans!']),
  Sandkaker: S('🧁 ⭐', ['burst'], ['pop', '🧁', 'Sandkake!']),
  Goro: S('🧇', ['rain'], ['pop', '🧇', 'Goro!']),
  Fattigman: S('🪙 🥨', ['rain'], ['pop', '🪙', 'Fattigmann!']),

  // Julepynt
  '1. desember': S('📅 🎄 ✨', ['burst'], ['pop', '🎄', 'Endelig!']),
  '1. søndag i advent': S('🕯️ ✨', ['burst'], ['pop', '🕯️', 'Første advent!']),
  'Slutten av november': S('🍂 ❄️', ['rain'], ['pop', '🍂', 'Snart jul!']),
  'Etter Halloween / 1. november': S('🎃 🎄', ['burst'], ['pop', '🎃', 'Rett fra gresskar til gran!']),
  'Midten av november': S('🍂', ['rain'], ['pop', '🍂', 'Tidlig ute!']),
  'Lille julaften (23. des)': S('⏰ 😅', ['shake'], ['burst'], ['pop', '😅', 'I siste liten!']),
  'Desember (generelt)': S('📅 ❄️', ['rain'], ['pop', '❄️', 'Desember!']),
  'November (generelt)': S('🍂 🍁', ['rain'], ['pop', '🍁', 'November!']),
  'Midt i desember': S('🎄 ❄️', ['rain'], ['pop', '🎄', 'Midt i blinken!']),
  'Når du vil': S('🤷 🎄', ['burst'], ['pop', '🤷', 'Når du vil!']),
};

const DEFAULT = S('✨ ⭐ 🎄', ['burst']);

// Sounds for each answer's reveal (see sound.js), played with the animation.
// [name, delay in seconds]
const ANSWER_SOUNDS = {
  'Brun julebrus': ['fizz', ['tada', 0.5]],
  'Rød julebrus': ['fizz', ['tada', 0.5]],
  'The Holiday': ['romance', 'jingle'],
  'Hjemme alene / Home Alone': ['thud', ['scream', 0.15]],
  'Love Actually': ['romance'],
  'Die Hard': ['explosion', ['tada', 0.6]],
  'Harry Potter': ['thunder', 'magic'],
  Klaus: ['jingle', ['whoosh', 0.3]],
  'Tre nøtter til Askepott': ['clipclop', ['magic', 0.6]],
  'Flåklypa Grand Prix': ['engine'],
  'Hjelp, det er juleferie!': ['buzz', ['boom', 0.8]],
  Elf: ['jingle', 'magic'],
  'A Christmas Carol (inkl. Disney-versjoner)': ['ghost'],
  Polarekspressen: ['train', ['jingle', 0.8]],
  'En opplevelse (sammen)': ['tada'],
  'Snille barn': ['heavenly'],
  'Noe hjemmelaget / håndlaget': ['sparkle', ['tada', 0.3]],
  'Spa / hudpleie / velvære': ['bubbles', 'heavenly'],
  'Klær / sokker / tøfler': ['boing', 'jingle'],
  Hjemmestrikket: ['pop', ['sparkle', 0.2]],
  'Det hun ønsker seg': ['page', ['tada', 0.2]],
  'En god bok': ['page', ['sparkle', 0.2]],
  'Kjærlighet / en klem': ['romance'],
  'Tid sammen / kvalitetstid': ['clock'],
  Ribbe: ['oink', ['crackle', 0.4]],
  Pinnekjøtt: ['baa', ['baa', 1]],
  'Vegetar (nøttestek, vegisterkaker o.l.)': ['crackle', 'sparkle'],
  Medisterkaker: ['sizzle', 'tada'],
  Kalkun: ['gobble', ['gobble', 0.9]],
  Julepølse: ['sizzle', 'boing'],
  'Torsk / fisk': ['bubbles', 'whoosh'],
  'Svensk julebord / julskinka': ['clink', ['tada', 0.4]],
  Reinsdyr: ['clipclop', 'jingle'],
  Ryper: ['tweet', 'whoosh'],
  'Elg / hjort': ['clipclop', 'whoosh'],
  And: ['quack', ['quack', 0.8]],
  Lutefisk: ['thud', ['blipDown', 0.3], ['bubbles', 0.4]],
  Kylling: ['cluck', 'whoosh'],
  Smultringer: ['jingle', 'sparkle'],
  Krumkaker: ['sparkle', 'tada'],
  Sirupsnipper: ['jingle', 'sparkle'],
  Berlinerkranser: ['sparkle', 'tada'],
  Sandkaker: ['sparkle'],
  Goro: ['jingle', 'sparkle'],
  Fattigman: ['coin', ['coin', 0.3], ['coin', 0.6]],
  '1. desember': ['tada', 'jingle'],
  '1. søndag i advent': ['candle'],
  'Slutten av november': ['jingle'],
  'Etter Halloween / 1. november': ['ghost', ['jingle', 1.6]],
  'Midten av november': ['whoosh', 'sparkle'],
  'Lille julaften (23. des)': ['clock', 'thud'],
  'Desember (generelt)': ['jingle', 'sparkle'],
  'November (generelt)': ['whoosh'],
  'Midt i desember': ['jingle', 'tada'],
  'Når du vil': ['boing', 'tada'],
};
const DEFAULT_SOUNDS = ['sparkle', 'jingle'];

const norm = (t) => String(t ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const byKey = new Map(Object.entries(EFFECTS).map(([text, fx]) => [norm(text), fx]));
const soundsByKey = new Map(Object.entries(ANSWER_SOUNDS).map(([text, list]) => [norm(text), list]));

function playSounds(list) {
  for (const item of list) {
    const [name, at = 0] = Array.isArray(item) ? item : [item];
    sfx(name, { at });
  }
}

const rand = (min, max) => min + Math.random() * (max - min);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

function makeLayer(ms) {
  const layer = document.createElement('div');
  layer.className = 'fx';
  document.body.append(layer);
  setTimeout(() => layer.remove(), ms);
  return layer;
}

function piece(layer, text, css, cls = '') {
  const el = document.createElement('span');
  el.className = `fx-piece ${cls}`;
  el.textContent = text;
  el.style.cssText = css;
  layer.append(el);
  return el;
}

const STEPS = {
  burst(layer, fx, origin, count = 24) {
    const { x, y } = origin;
    for (let i = 0; i < count; i++) {
      const angle = rand(0, Math.PI * 2);
      const dist = rand(140, 420);
      piece(
        layer,
        pick(fx.emojis),
        `left:${x}px;top:${y}px;font-size:${rand(1.8, 3.6)}rem;
         --dx:${Math.cos(angle) * dist}px;--dy:${Math.sin(angle) * dist - 80}px;--r:${rand(-360, 360)}deg;
         animation-delay:${rand(0, 0.15)}s`,
        'burst',
      );
    }
  },
  rain(layer, fx, _origin, count = 30) {
    for (let i = 0; i < count; i++) {
      piece(
        layer,
        pick(fx.emojis),
        `left:${rand(0, 100)}%;top:-60px;font-size:${rand(1.8, 3.4)}rem;--r:${rand(-200, 200)}deg;
         animation-delay:${rand(0, 0.9)}s;animation-duration:${rand(1.8, 2.8)}s`,
        'rain',
      );
    }
  },
  rise(layer, fx, _origin, count = 26) {
    for (let i = 0; i < count; i++) {
      piece(
        layer,
        pick(fx.emojis),
        `left:${rand(0, 100)}%;bottom:-60px;font-size:${rand(1.6, 3.2)}rem;--sway:${rand(-60, 60)}px;
         animation-delay:${rand(0, 0.9)}s;animation-duration:${rand(2, 3)}s`,
        'rise',
      );
    }
  },
  cross(layer, _fx, _origin, emoji) {
    piece(layer, emoji, `top:${rand(18, 40)}%;font-size:9rem`, 'cross');
  },
  pop(layer, _fx, _origin, emoji, text) {
    const el = document.createElement('div');
    el.className = 'fx-pop';
    el.innerHTML = `<span class="fx-pop-emoji"></span><span class="fx-pop-text"></span>`;
    el.children[0].textContent = emoji;
    el.children[1].textContent = text;
    layer.append(el);
  },
  flash(layer, _fx, _origin, color = '#fff') {
    piece(layer, '', `background:${color}`, 'flash');
  },
  flicker(layer) {
    piece(layer, '', 'background:#fff6c0', 'flicker');
  },
  shake() {
    const app = document.getElementById('app');
    app.classList.remove('fx-shake');
    void app.offsetWidth;
    app.classList.add('fx-shake');
    setTimeout(() => app.classList.remove('fx-shake'), 700);
  },
};

// Plays the reveal animation for `answerText` around `tile`. `mini` is a
// short burst, for answers nobody found that are revealed at the end.
export function playAnswer(answerText, tile, { mini = false } = {}) {
  tile?.classList.add('celebrate');
  if (mini) sfx('softDing');
  else playSounds(soundsByKey.get(norm(answerText)) ?? DEFAULT_SOUNDS);
  if (reducedMotion()) return;
  const fx = byKey.get(norm(answerText)) ?? DEFAULT;
  const rect = tile?.getBoundingClientRect();
  const origin = rect
    ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    : { x: innerWidth / 2, y: innerHeight / 2 };
  const layer = makeLayer(4000);
  if (mini) return STEPS.burst(layer, fx, origin, 10);
  for (const [name, ...args] of fx.steps) STEPS[name](layer, fx, origin, ...args);
}

// Answer texts that have their own animation (for the preview page).
export const effectNames = () => Object.keys(EFFECTS);

// Runs effect steps on their own, e.g. runEffect('🎁 🎄 ⭐', ['rain', 40]).
export function runEffect(emojis, ...steps) {
  if (reducedMotion()) return;
  const fx = S(emojis, ...steps);
  const layer = makeLayer(6000);
  const origin = { x: innerWidth / 2, y: innerHeight / 2 };
  for (const [name, ...args] of fx.steps) STEPS[name](layer, fx, origin, ...args);
}

// Santa's sleigh with reindeer flying across the sky, with jingle bells.
export function sleigh() {
  sfx('jingle');
  sfx('jingle', { at: 1.2 });
  if (reducedMotion()) return;
  const layer = makeLayer(5000);
  piece(layer, '🦌🦌🛷', `top:${rand(8, 22)}%;font-size:6rem;white-space:nowrap`, 'cross sleigh');
}

// Fireworks on a full-screen canvas. Rockets launch every ~`rate` ms for
// `duration` ms, then the sky clears. `onBurst` is called on each explosion.
// Returns a stop function.
export function fireworks({ duration = 15000, rate = 500, onBurst } = {}) {
  if (reducedMotion()) return () => {};
  const canvas = document.createElement('canvas');
  canvas.className = 'fireworks';
  document.body.append(canvas);
  const g = canvas.getContext('2d');
  const dpr = Math.min(2, devicePixelRatio || 1);
  let w = 0;
  let h = 0;
  const resize = () => {
    w = canvas.width = innerWidth * dpr;
    h = canvas.height = innerHeight * dpr;
  };
  resize();
  addEventListener('resize', resize);

  const colors = ['#ff4d5e', '#ffd84d', '#4dd97a', '#5db8ff', '#ffffff', '#ff9de2', '#ffb347'];
  const rockets = [];
  const sparks = [];
  const start = performance.now();
  let nextLaunch = start;
  let frame;

  const explode = (r) => {
    const count = 70 + Math.floor(Math.random() * 60);
    const multi = Math.random() < 0.3;
    const speed = rand(2.5, 5.5) * dpr;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + rand(-0.05, 0.05);
      const v = speed * rand(0.4, 1);
      sparks.push({
        x: r.x,
        y: r.y,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v,
        life: 1,
        decay: rand(0.008, 0.016),
        color: multi ? pick(colors) : r.color,
      });
    }
    onBurst?.(r.x / w);
  };

  const tick = (now) => {
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = 'rgba(0, 0, 0, 0.22)';
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter';

    if (now - start < duration && now >= nextLaunch) {
      rockets.push({
        x: rand(0.12, 0.88) * w,
        y: h,
        vx: rand(-1, 1) * dpr,
        vy: -rand(0.013, 0.018) * h,
        top: rand(0.12, 0.45) * h,
        color: pick(colors),
      });
      nextLaunch = now + rate * rand(0.4, 1.5);
    }
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.x += r.vx;
      r.y += r.vy;
      r.vy += 0.12 * dpr;
      g.fillStyle = '#fff6c0';
      g.beginPath();
      g.arc(r.x, r.y, 2.5 * dpr, 0, Math.PI * 2);
      g.fill();
      if (r.y <= r.top || r.vy >= -1) {
        rockets.splice(i, 1);
        explode(r);
      }
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.vx *= 0.985;
      p.vy = p.vy * 0.985 + 0.06 * dpr;
      p.x += p.vx;
      p.y += p.vy;
      p.life -= p.decay;
      if (p.life <= 0) {
        sparks.splice(i, 1);
        continue;
      }
      g.globalAlpha = p.life;
      g.fillStyle = p.color;
      g.beginPath();
      g.arc(p.x, p.y, 2.2 * dpr, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    if (now - start < duration || rockets.length || sparks.length) frame = requestAnimationFrame(tick);
    else stop();
  };
  frame = requestAnimationFrame(tick);

  function stop() {
    cancelAnimationFrame(frame);
    removeEventListener('resize', resize);
    canvas.remove();
  }
  return stop;
}
