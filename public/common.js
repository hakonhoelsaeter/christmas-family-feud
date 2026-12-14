export const $ = (sel, root = document) => root.querySelector(sel);

export function esc(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
}

export const ordinal = (n) => `${n}.`;

// Drives [data-timer] and [data-bar] inside root. Returns a stop function.
export function countdown(root, remainingMs, totalMs) {
  const end = performance.now() + remainingMs;
  const label = $('[data-timer]', root);
  const bar = $('[data-bar]', root);
  let frame;
  const tick = () => {
    const left = Math.max(0, end - performance.now());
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

// The answer board, laid out in two columns like the TV show.
export function board(answers, className = 'board') {
  return `<div class="${className}" style="--rows:${Math.ceil(answers.length / 2)}">${answers
    .map(
      (a, i) => `
      <div class="tile${a.found ? ' hit' : ''}" data-tile="${i}">
        <div class="tile-inner">
          <div class="tile-front"><span class="num">${i + 1}</span><span class="found" data-found="${i}"></span></div>
          <div class="tile-back">
            <span class="ans">${esc(a.text)}${a.foundBy != null ? `<small>${a.foundBy} fant den</small>` : ''}</span>
            <span class="pts">${a.points ?? ''}</span>
          </div>
        </div>
      </div>`,
    )
    .join('')}</div>`;
}
