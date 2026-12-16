export const $ = (sel, root = document) => root.querySelector(sel);

// A page left open across a server restart still runs the old code (and the
// old game is gone anyway), so reload it when we reconnect to a new server.
export function reloadOnRestart(socket) {
  let bootId = null;
  socket.on('server:hello', (msg) => {
    if (bootId && msg.bootId !== bootId) reloadPage();
    bootId = msg.bootId;
  });
}

// Reloads, but at most once every 10 seconds so a real bug can't loop.
export function reloadPage() {
  try {
    if (Date.now() - Number(sessionStorage.getItem('reloadedAt')) < 10_000) return;
    sessionStorage.setItem('reloadedAt', Date.now());
  } catch {}
  location.reload();
}

export function esc(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
}

export const ordinal = (n) => `${n}.`;

// Drives [data-timer] and [data-bar] inside root. `onSecond(n)` is called
// each time the whole seconds left drop to n. Returns a stop function.
export function countdown(root, remainingMs, totalMs, onSecond) {
  const end = performance.now() + remainingMs;
  const label = $('[data-timer]', root);
  const bar = $('[data-bar]', root);
  let frame;
  let lastSecond = Math.ceil(remainingMs / 1000);
  const tick = () => {
    const left = Math.max(0, end - performance.now());
    const second = Math.ceil(left / 1000);
    if (second !== lastSecond) {
      lastSecond = second;
      onSecond?.(second);
    }
    if (label) {
      label.textContent = Math.ceil(left / 1000);
      label.classList.toggle('urgent', left <= 5000);
    }
    if (bar) bar.style.width = `${(left / totalMs) * 100}%`;
    if (left > 0) frame = requestAnimationFrame(tick);
  };
  tick();
  return () => cancelAnimationFrame(frame);
}

const names = (list) => (list.length > 3 ? `${list.slice(0, 3).join(', ')} +${list.length - 3}` : list.join(', '));

// The answer board, laid out in two columns like the TV show.
// Shown answers start flipped, except new ones when `holdNew` is set so the
// caller can flip them with an animation.
export function board(answers, className = 'board', { holdNew = false, showBy = false } = {}) {
  return `<div class="${className}" style="--rows:${Math.ceil(answers.length / 2)}">${answers
    .map((a, i) => {
      const flipped = a.shown && !(holdNew && a.isNew);
      const cls = `tile${a.found ? ' hit' : ''}${flipped ? ' flipped' : ''}${a.missed ? ' missed' : ''}${a.isNew ? ' new' : ''}`;
      const by =
        showBy && a.takenBy?.length
          ? `<small>${esc(names(a.takenBy))} · +${a.points * 2 ** (a.takenRound - 1)}</small>`
          : '';
      return `
      <div class="${cls}" data-tile="${i}">
        <div class="tile-inner">
          <div class="tile-front"><span class="num">${i + 1}</span></div>
          <div class="tile-back">
            <span class="ans">${esc(a.text)}${by}</span>
            <span class="pts">${a.points ?? ''}</span>
          </div>
        </div>
      </div>`;
    })
    .join('')}</div>`;
}

// Round 1, then the bonus rounds: "Bonusrunde", "Bonus-bonusrunde", …
export const roundName = (round) => (round === 1 ? 'Runde 1' : `${'Bonus-'.repeat(round - 2)}${round === 2 ? 'B' : 'b'}onusrunde`);

// "Runde 3", "Bonusrunde · ×2", "Bonus-bonusrunde · ×4". One runde is one
// question, so the main round is numbered by the question (qIndex is 0-based).
export const roundLabel = (r, qIndex) => (r.round === 1 ? `Runde ${qIndex + 1}` : `${roundName(r.round)} · ×${r.multiplier}`);

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// The final screen's big moment: when the winner is revealed on the big
// screen. Phones wait until then so they don't spoil it.
export const FINAL_REVEAL_MS = 8600;

// Spins a number up from `from` to `to`, easing out. Returns a stop function.
export function countUp(el, from, to, ms = 1500, done) {
  if (reducedMotion() || from === to) {
    el.textContent = to;
    done?.();
    return () => {};
  }
  const start = performance.now();
  let frame;
  const tick = (now) => {
    const t = Math.min(1, (now - start) / ms);
    el.textContent = Math.round(from + (to - from) * (1 - (1 - t) ** 3));
    if (t < 1) frame = requestAnimationFrame(tick);
    else done?.();
  };
  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}

// Moves `els` into this order inside `container`, sliding each one from its
// old position to the new one (FLIP).
export function reorder(container, els, ms = 1000) {
  const before = new Map(els.map((el) => [el, el.getBoundingClientRect().top]));
  els.forEach((el) => container.appendChild(el));
  for (const el of els) {
    const dy = before.get(el) - el.getBoundingClientRect().top;
    el.style.transition = 'none';
    el.style.transform = dy ? `translateY(${dy}px)` : '';
    el.style.zIndex = dy > 0 ? 2 : 1; // climbers pass over the others
  }
  void container.offsetHeight;
  for (const el of els) {
    el.style.transition = `transform ${ms}ms cubic-bezier(0.5, 1.3, 0.4, 1), background-color 0.6s, color 0.6s, opacity 0.6s`;
    el.style.transform = '';
  }
}

// A burst of festive confetti and snowflakes falling over the whole screen.
export function confetti(count = 120) {
  if (reducedMotion()) return;
  const colors = ['#d4283c', '#2ba15a', '#ffc83d', '#ffffff', '#5db8ff'];
  const layer = document.createElement('div');
  layer.className = 'confetti';
  for (let i = 0; i < count; i++) {
    const piece = document.createElement('i');
    const flake = Math.random() < 0.2;
    if (flake) piece.textContent = Math.random() < 0.5 ? '❄' : '⭐';
    piece.className = flake ? 'flake' : '';
    piece.style.cssText = `left:${Math.random() * 100}%;
      --dx:${Math.round((Math.random() - 0.5) * 300)}px;
      --r:${Math.round((Math.random() - 0.5) * 1440)}deg;
      animation-delay:${(Math.random() * 0.8).toFixed(2)}s;
      animation-duration:${(2.6 + Math.random() * 2.4).toFixed(2)}s;
      ${flake ? '' : `background:${colors[i % colors.length]};`}`;
    layer.append(piece);
  }
  document.body.append(layer);
  setTimeout(() => layer.remove(), 6000);
}
