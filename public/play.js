import { $, board, countdown, esc, ordinal } from './common.js';

const socket = io();
const app = $('#app');
const params = new URLSearchParams(location.search);

let screenKey = null;
let stopTimer = () => {};

function savedPlayer() {
  try {
    const saved = JSON.parse(localStorage.getItem('player'));
    // A link with a different PIN means a new game.
    if (saved && params.get('pin') && params.get('pin') !== saved.pin) return null;
    return saved;
  } catch {
    return null;
  }
}

socket.on('connect', () => {
  const saved = savedPlayer();
  if (saved) {
    socket.emit('player:join', saved, (res) => {
      if (!res.error) return;
      localStorage.removeItem('player');
      showJoin();
    });
  } else if (screenKey !== 'join') {
    showJoin();
  }
});

socket.on('player:kicked', () => showMessage('Du ble fjernet fra spillet.'));
socket.on('session:ended', () => showMessage('Verten avsluttet spillet. Takk for at du spilte!'));

function showMessage(text) {
  localStorage.removeItem('player');
  setScreen('message');
  app.innerHTML = `<div class="center"><h1 class="logo">Feud!</h1><p>${esc(text)}</p>
    <a class="btn primary big" href="/play">Bli med i et nytt spill</a></div>`;
}

function setScreen(key) {
  screenKey = key;
  stopTimer();
}

function showJoin(error = '') {
  setScreen('join');
  app.innerHTML = `
    <form class="join" data-join>
      <h1 class="logo">Feud!</h1>
      <input name="pin" inputmode="numeric" autocomplete="off" placeholder="Spill-PIN" maxlength="7"
        value="${esc(params.get('pin') ?? '')}" required>
      <input name="nickname" maxlength="20" autocomplete="off" placeholder="Kallenavn" required>
      <button class="btn primary big">Bli med</button>
      <p class="error" data-error>${esc(error)}</p>
    </form>`;
  const form = $('[data-join]');
  const { pin, nickname } = form.elements;
  (pin.value ? nickname : pin).focus();
  form.onsubmit = (e) => {
    e.preventDefault();
    const payload = { pin: pin.value.replace(/\D/g, ''), name: nickname.value.trim() };
    socket.emit('player:join', payload, (res) => {
      if (res.error) return ($('[data-error]').textContent = res.error);
      localStorage.setItem('player', JSON.stringify({ pin: payload.pin, playerId: res.playerId }));
    });
  };
}

socket.on('player:state', (s) => {
  const key = s.round ? `${s.phase}:${s.qIndex}` : s.phase;
  if (key === screenKey && s.phase === 'question') return updateQuestion(s);
  setScreen(key);
  screens[s.phase](s);
});

const screens = {
  lobby(s) {
    app.innerHTML = `
      <div class="center">
        <h1>Du er med!</h1>
        <p class="big-name">${esc(s.name)}</p>
        <p>Ser du navnet ditt på storskjermen?</p>
        <p class="muted">Venter på at verten starter…</p>
      </div>`;
  },

  question(s) {
    app.innerHTML = `
      <div class="play">
        <header class="play-top">
          <span class="pill">${s.qIndex + 1} / ${s.total}</span>
          <span class="pill" data-score></span>
          <span class="timer small" data-timer></span>
        </header>
        <div class="timebar"><div data-bar></div></div>
        <h2 class="play-q">${esc(s.round.text)}</h2>
        <div data-board></div>
        <div class="strikes" data-strikes></div>
        <form class="guess" data-guess>
          <input name="guess" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"
            enterkeyhint="send" maxlength="60" placeholder="Skriv en gjetning…">
          <button class="btn primary">Gjett</button>
        </form>
        <p class="done-msg" data-done hidden></p>
      </div>
      <div class="toast" data-toast></div>
      <div class="big-x" data-x>✕</div>`;

    const form = $('[data-guess]');
    const input = form.elements.guess;
    // Keep the keyboard open when tapping the button.
    $('button', form).onpointerdown = (e) => e.preventDefault();
    form.onsubmit = (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      socket.emit('player:guess', { text }, feedback);
    };
    updateQuestion(s);
    input.focus();
  },

  reveal(s) {
    const r = s.round;
    const found = r.answers.filter((a) => a.found).length;
    app.innerHTML = `
      <div class="center result ${r.answers.some((a) => a.found) ? 'good' : 'bad'}">
        <h1>${s.roundPoints ? `+${s.roundPoints}` : 'Ingen poeng'}</h1>
        <p>${found ? `Du fant ${found} av ${r.answers.length} svar` : 'Bedre lykke neste runde!'}</p>
        ${board(r.answers, 'mini-board revealed')}
      </div>`;
  },

  leaderboard(s) {
    app.innerHTML = `
      <div class="center">
        <p class="muted">Du ligger på</p>
        <p class="rank-big">${ordinal(s.rank)}</p>
        <p>plass av ${s.playerCount} spillere</p>
        <p class="score-big">${s.score} poeng</p>
        ${s.roundPoints ? `<p class="gain">+${s.roundPoints} denne runden</p>` : ''}
        <p class="muted">Se på storskjermen 👀</p>
      </div>`;
  },

  final(s) {
    const medal = ['🥇', '🥈', '🥉'][s.rank - 1] ?? '🎉';
    localStorage.removeItem('player');
    app.innerHTML = `
      <div class="center">
        <p class="medal">${medal}</p>
        <p class="muted">Du kom på</p>
        <p class="rank-big">${ordinal(s.rank)}</p>
        <p class="score-big">${s.score} poeng</p>
        <a class="btn ghost" href="/play">Spill igjen</a>
      </div>`;
  },
};

function updateQuestion(s) {
  const r = s.round;
  $('[data-score]').textContent = `${s.score} poeng`;
  $('[data-board]').innerHTML = board(r.answers, 'mini-board');
  $('[data-strikes]').innerHTML = Array.from(
    { length: r.maxStrikes },
    (_, i) => `<span class="${i < r.strikes ? 'on' : ''}">✕</span>`,
  ).join('');
  $('[data-guess]').hidden = r.done;
  const done = $('[data-done]');
  done.hidden = !r.done;
  done.textContent =
    r.strikes >= r.maxStrikes ? 'Tre kryss! Vent til runden er over.' : 'Du fant alle svarene! 🎉';
  stopTimer();
  stopTimer = countdown(app, r.remainingMs, r.timeLimit * 1000);
}

const FEEDBACK = {
  correct: (r) => [`+${r.points} · ${r.answer}`, 'good'],
  duplicate: (r) => [`Du har allerede «${r.answer}»`, 'meh'],
  repeat: () => ['Det har du allerede prøvd', 'meh'],
  wrong: (r) => [`Ikke på tavla (${r.strikes}/${r.maxStrikes})`, 'bad'],
  locked: () => ['Ingen flere gjetninger denne runden', 'meh'],
  closed: () => ['Runden er over', 'meh'],
};

function feedback(res) {
  const [text, tone] = res.error ? [res.error, 'bad'] : (FEEDBACK[res.result]?.(res) ?? []);
  if (!text) return;
  const toast = $('[data-toast]');
  if (!toast) return;
  toast.textContent = text;
  toast.className = `toast ${tone}`;
  void toast.offsetWidth; // restart the transition
  toast.classList.add('show');
  clearTimeout(feedback.timer);
  feedback.timer = setTimeout(() => toast.classList.remove('show'), 1800);

  if (res.result === 'wrong') {
    const x = $('[data-x]');
    x.classList.remove('show');
    void x.offsetWidth;
    x.classList.add('show');
    navigator.vibrate?.(200);
  }
}
