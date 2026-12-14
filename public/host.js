import { $, board, countdown, esc } from './common.js';

const socket = io();
const app = $('#app');
const controls = $('#controls');
const params = new URLSearchParams(location.search);

let state = null;
let screenKey = null;
let cleanups = [];

const runCleanups = () => {
  cleanups.forEach((fn) => fn());
  cleanups = [];
};
const later = (fn, ms) => {
  const id = setTimeout(fn, ms);
  cleanups.push(() => clearTimeout(id));
};

const savedHost = () => {
  try {
    return JSON.parse(sessionStorage.getItem('host'));
  } catch {
    return null;
  }
};

socket.on('connect', () => {
  const saved = savedHost();
  if (saved) {
    socket.emit('host:resume', saved, (res) => {
      if (!res.error) return;
      sessionStorage.removeItem('host');
      showPicker();
    });
  } else if (params.get('game')) {
    createGame(params.get('game'));
  } else if (!state) {
    showPicker();
  }
});

function createGame(gameId) {
  history.replaceState(null, '', '/host');
  socket.emit('host:create', { gameId }, (res) => {
    if (res.error) {
      alert(res.error);
      return showPicker();
    }
    sessionStorage.setItem('host', JSON.stringify(res));
  });
}

async function showPicker() {
  state = null;
  screenKey = null;
  runCleanups();
  controls.hidden = true;
  const games = await fetch('/api/games').then((r) => r.json());
  app.innerHTML = `
    <div class="picker">
      <h1 class="logo">Feud!</h1>
      <h2>Velg et spill</h2>
      ${
        games.length
          ? `<ul class="game-list">${games
              .map(
                (g) => `<li><button class="game-card" data-id="${esc(g.id)}">
                  <strong>${esc(g.title)}</strong><span>${g.questions.length} spørsmål</span></button></li>`,
              )
              .join('')}</ul>`
          : '<p class="muted">Ingen spill ennå.</p>'
      }
      <a class="btn ghost" href="/admin">Lag og rediger spill</a>
    </div>`;
  app.querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => createGame(b.dataset.id)));
}

socket.on('host:state', (s) => {
  state = s;
  const key = s.phase === 'lobby' ? 'lobby' : `${s.phase}:${s.qIndex}`;
  if (key !== screenKey || s.phase === 'lobby') {
    screenKey = key;
    runCleanups();
    screens[s.phase](s);
  } else if (s.phase === 'question') {
    updateQuestion(s);
  }
  renderControls(s);
});

const screens = {
  lobby(s) {
    const url = new URL(s.joinUrl);
    app.innerHTML = `
      <div class="lobby">
        <div class="join-panel">
          <p>Bli med på mobilen på</p>
          <p class="join-url">${esc(url.host)}/play</p>
          <p class="label">Spill-PIN</p>
          <p class="pin">${s.pin.replace(/(\d{3})(\d{3})/, '$1 $2')}</p>
          <img class="qr" src="${s.qr}" alt="QR-kode for å bli med">
        </div>
        <div class="lobby-players">
          <h1>${esc(s.title)}</h1>
          <p class="count">${s.players.length} ${s.players.length === 1 ? 'spiller' : 'spillere'}</p>
          <ul class="chips">${
            s.players
              .map(
                (p) => `<li><button class="chip${p.online ? '' : ' offline'}" data-kick="${p.id}"
                  title="Klikk for å fjerne">${esc(p.name)}</button></li>`,
              )
              .join('') || '<li class="muted">Venter på spillere…</li>'
          }</ul>
        </div>
      </div>`;
    app.querySelectorAll('[data-kick]').forEach(
      (b) =>
        (b.onclick = () => {
          if (confirm(`Fjerne ${b.textContent}?`)) socket.emit('host:kick', { playerId: b.dataset.kick });
        }),
    );
  },

  question(s) {
    app.innerHTML = `
      <div class="round">
        <div class="round-top">
          <span class="pill">Spørsmål ${s.qIndex + 1} / ${s.total}</span>
          <span class="timer" data-timer></span>
        </div>
        <div class="timebar"><div data-bar></div></div>
        <h1 class="q-text">${esc(s.question.text)}</h1>
        ${board(s.question.answers.map(() => ({})))}
        <p class="round-status" data-status></p>
      </div>`;
    updateQuestion(s);
  },

  reveal(s) {
    const q = s.question;
    app.innerHTML = `
      <div class="round">
        <div class="round-top">
          <span class="pill">Spørsmål ${s.qIndex + 1} / ${s.total}</span>
          <span class="pill">Tiden er ute!</span>
        </div>
        <h1 class="q-text">${esc(q.text)}</h1>
        ${board(q.answers)}
      </div>`;
    // Flip from the bottom answer up to #1 for suspense.
    [...app.querySelectorAll('.tile')]
      .reverse()
      .forEach((tile, n) => later(() => tile.classList.add('flipped'), 500 + n * 650));
  },

  leaderboard(s) {
    app.innerHTML = `
      <div class="leaderboard">
        <h1>Poengtavle</h1>
        <ol class="lb">${s.leaderboard
          .slice(0, 10)
          .map(
            (p, i) => `<li style="--i:${i}">
              <span class="rank">${p.rank}</span>
              <span class="name">${esc(p.name)}${movement(p)}</span>
              <span class="gain">${p.roundPoints ? `+${p.roundPoints}` : ''}</span>
              <span class="score">${p.score}</span>
            </li>`,
          )
          .join('')}</ol>
      </div>`;
  },

  final(s) {
    const [first, second, third] = s.leaderboard;
    const spot = (p, place) =>
      p
        ? `<div class="podium-spot p${place}">
            <div class="podium-name">${esc(p.name)}</div>
            <div class="podium-score">${p.score} poeng</div>
            <div class="podium-block">${place}</div>
          </div>`
        : '<div></div>';
    app.innerHTML = `
      <div class="final">
        <h1>🏆 ${esc(s.title)}</h1>
        <div class="podium">${spot(second, 2)}${spot(first, 1)}${spot(third, 3)}</div>
        ${
          s.leaderboard.length > 3
            ? `<ol class="rest" start="4">${s.leaderboard
                .slice(3)
                .map((p) => `<li><span>${esc(p.name)}</span><span>${p.score}</span></li>`)
                .join('')}</ol>`
            : ''
        }
      </div>`;
  },
};

function updateQuestion(s) {
  const q = s.question;
  q.answers.forEach((a, i) => {
    $(`[data-found="${i}"]`, app).textContent = a.foundBy ? `${a.foundBy} ✓` : '';
  });
  $('[data-status]', app).textContent = `${q.doneCount} av ${s.players.length} spillere er ferdige`;
  runCleanups();
  cleanups.push(countdown(app, q.remainingMs, q.timeLimit * 1000));
}

function movement(p) {
  if (!p.prevRank || p.prevRank === p.rank) return '';
  return p.prevRank > p.rank
    ? `<span class="up">▲ ${p.prevRank - p.rank}</span>`
    : `<span class="down">▼ ${p.rank - p.prevRank}</span>`;
}

function renderControls(s) {
  const labels = {
    lobby: 'Start spillet',
    question: 'Avslutt runden',
    reveal: s.isLast ? 'Resultater' : 'Poengtavle',
    leaderboard: 'Neste spørsmål',
    final: 'Tilbake til spill',
  };
  controls.hidden = false;
  controls.innerHTML = `
    <span class="ctl-info">PIN <strong>${s.pin}</strong> · ${s.players.length} spillere</span>
    <button class="btn primary" data-next ${s.phase === 'lobby' && !s.players.length ? 'disabled' : ''}>
      ${labels[s.phase]} →
    </button>`;
  $('[data-next]', controls).onclick = next;
}

function next() {
  if (!state) return;
  if (state.phase === 'final') {
    socket.emit('host:end');
    sessionStorage.removeItem('host');
    return showPicker();
  }
  socket.emit('host:next', {}, (res) => res.error && alert(res.error));
}

document.addEventListener('keydown', (e) => {
  if (e.target !== document.body || !state) return;
  if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'Enter') {
    e.preventDefault();
    if (!(state.phase === 'lobby' && !state.players.length)) next();
  }
});
