import { fireworks } from './effects.js';
import { $, board, confetti, countdown, countUp, esc, FINAL_REVEAL_MS, ordinal, reloadOnRestart, reloadPage, roundLabel, roundName } from './common.js';

// WebSocket only: the HTTP-polling fallback floods tunnels when many phones join at once.
const socket = io({ transports: ['websocket'] });
reloadOnRestart(socket);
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
  if (!screens[s.phase]) return reloadPage();
  const key = s.round
    ? `${s.phase}:${s.qIndex}:${s.round.round}:${s.round.over}`
    : s.quiz
      ? `${s.phase}:bart${s.quiz.index}`
      : s.phase;
  // Same screen: only the answering screens update live; others would just
  // restart their animations.
  if (key === screenKey) {
    if (s.phase === 'question') updateQuestion(s);
    if (s.phase === 'quiz') updateQuiz(s);
    return;
  }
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
    const r = s.round;
    app.innerHTML = `
      <div class="play">
        <header class="play-top">
          <span class="pill">${s.qIndex + 1} / ${s.total}</span>
          <span class="pill${r.multiplier > 1 ? ' hot' : ''}">${roundLabel(r, s.qIndex)}</span>
          <span class="pill" data-score></span>
          <span class="timer small" data-timer></span>
        </header>
        <div class="timebar"><div data-bar></div></div>
        <h2 class="play-q">${esc(r.text)}</h2>
        ${r.round > 1 ? '<p class="bonus-note">Svarene på tavla er tatt – finn et av de som er igjen!</p>' : ''}
        <div data-board></div>
        <form class="guess" data-guess>
          <input name="guess" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"
            enterkeyhint="send" maxlength="60" placeholder="Ditt svar (kun ett forsøk!)">
          <button class="btn primary">Svar</button>
        </form>
        <p class="done-msg" data-done hidden></p>
      </div>
      <div class="toast" data-toast></div>`;

    const form = $('[data-guess]');
    const input = form.elements.guess;
    // Keep the keyboard open when tapping the button.
    $('button', form).onpointerdown = (e) => e.preventDefault();
    form.onsubmit = (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text || form.hidden) return;
      // Lock right away so a double tap can't send a second answer.
      form.hidden = true;
      socket.emit('player:guess', { text }, (res) => {
        if (res.error || res.result === 'empty') {
          form.hidden = false;
          return toast(res.error || 'Skriv et svar', 'bad');
        }
        input.value = '';
        input.blur();
      });
    };
    updateQuestion(s);
    input.focus();
  },

  roundEnd(s) {
    const r = s.round;
    const a = r.answer;
    const [head, sub, tone] = !a
      ? ['Ingen svar', 'Du rakk ikke å svare denne runden', 'bad']
      : a.points
        ? [`+${a.points}`, a.text, 'good']
        : a.alreadyTaken
          ? ['Allerede tatt', `«${a.text}» lå allerede på tavla`, 'bad']
          : ['Feil', `«${a.text}» var ikke på tavla`, 'bad'];
    app.innerHTML = `
      <div class="center result ${tone}">
        <h1>${esc(head)}</h1>
        <p>${esc(sub)}</p>
        ${board(r.answers, 'mini-board')}
        ${
          r.over
            ? `<p class="gain">${s.roundPoints ? `+${s.roundPoints} poeng på dette spørsmålet` : ''}</p>`
            : `<p><strong>${roundName(r.round + 1)} med resten av svarene – ×${r.multiplier * 2} poeng!</strong></p>`
        }
      </div>`;
  },

  quizIntro(s) {
    app.innerHTML = `
      <div class="center">
        <p class="quiz-kicker">Bonusrunde!</p>
        <h1>Hvem sin bart?</h1>
        <p class="medal">🥸</p>
        <p>Se på barten på storskjermen og trykk på riktig navn her.</p>
        <p class="gain">${s.quiz.points} poeng per riktig svar</p>
      </div>`;
  },

  quiz(s) {
    const q = s.quiz;
    app.innerHTML = `
      <div class="play quiz-play">
        <header class="play-top">
          <span class="pill hot">Bart ${q.index + 1} / ${q.total}</span>
          <span class="pill">${s.score} poeng</span>
          <span class="timer small" data-timer></span>
        </header>
        <div class="timebar"><div data-bar></div></div>
        <h2 class="play-q">Hvem sin bart er det?</h2>
        <div class="quiz-buttons${q.options.length > 4 ? ' many' : ''}" data-choices>${q.options
          .map(
            (name, i) => `<button class="opt o${i}" data-choice="${i}">
              <span class="shape">${SHAPES[i]}</span><span class="opt-name">${esc(name)}</span></button>`,
          )
          .join('')}</div>
        <p class="done-msg" data-done hidden></p>
      </div>
      <div class="toast" data-toast></div>`;
    app.querySelectorAll('[data-choice]').forEach((b) => {
      b.onclick = () => {
        const box = $('[data-choices]');
        if (box.hidden) return;
        // Lock right away so a double tap can't send a second answer.
        box.hidden = true;
        showChoice(q.options[b.dataset.choice]);
        socket.emit('player:choose', { index: Number(b.dataset.choice) }, (res) => {
          if (!res.error) return;
          box.hidden = false;
          $('[data-done]').hidden = true;
          toast(res.error, 'bad');
        });
      };
    });
    updateQuiz(s);
  },

  quizReveal(s) {
    const q = s.quiz;
    const [head, tone] =
      q.choice == null ? ['Ingen svar', 'bad'] : q.choice === q.correct ? [`+${q.points}`, 'good'] : ['Feil', 'bad'];
    app.innerHTML = `
      <div class="center result ${tone}">
        <h1>${head}</h1>
        ${q.photo ? `<img class="reveal-photo" src="${esc(q.photo)}" alt="${esc(q.name)}">` : ''}
        <p>Det var <strong>${esc(q.name)}</strong> sin bart!</p>
        ${q.choice != null && q.choice !== q.correct ? `<p class="muted">Du svarte ${esc(q.options[q.choice])}</p>` : ''}
        <p class="muted">Se på storskjermen 👀</p>
      </div>`;
    if (q.choice === q.correct) confetti(60);
  },

  leaderboard(s) {
    app.innerHTML = `
      <div class="center">
        <p class="muted">Du ligger på</p>
        <p class="rank-big pop-in">${ordinal(s.rank)}</p>
        <p>plass av ${s.playerCount} spillere</p>
        <p class="score-big"><span data-count>${s.score - s.roundPoints}</span> poeng</p>
        ${s.roundPoints ? `<p class="gain pop-in late">+${s.roundPoints} denne runden</p>` : ''}
        <p class="muted">Se på storskjermen 👀</p>
      </div>`;
    spin(s.score - s.roundPoints, s.score, 900);
  },

  // Waits for the big screen's winner reveal, then shows the result. The
  // winner's phone goes all in: fireworks, confetti and vibration.
  final(s) {
    localStorage.removeItem('player');
    app.innerHTML = `
      <div class="center">
        <p class="medal drum">🥁</p>
        <h1>Og vinneren er …</h1>
        <p class="muted">Se på storskjermen!</p>
      </div>`;
    const timers = [];
    const stops = [];
    stopTimer = () => {
      timers.forEach(clearTimeout);
      stops.forEach((stop) => stop());
    };
    timers.push(setTimeout(() => revealFinal(s, timers, stops), FINAL_REVEAL_MS));
  },
};

function revealFinal(s, timers, stops) {
  const winner = s.rank === 1;
  const medal = ['🥇', '🥈', '🥉'][s.rank - 1] ?? '🎉';
  app.innerHTML = `
    <div class="center${winner ? ' you-won' : ''}">
      <p class="medal">${winner ? '🏆' : medal}</p>
      ${winner ? '<h1 class="ws-name">DU VANT!</h1>' : '<p class="muted">Du kom på</p>'}
      <p class="rank-big pop-in">${ordinal(s.rank)}</p>
      <p class="score-big"><span data-count>0</span> poeng</p>
      <a class="btn ghost" href="/play">Spill igjen</a>
    </div>`;
  stops.push(countUp($('[data-count]'), 0, s.score, 1500));
  if (winner) {
    navigator.vibrate?.([300, 100, 300, 100, 600]);
    stops.push(fireworks({ duration: 20000, rate: 600 }));
    for (let i = 0; i < 6; i++) timers.push(setTimeout(() => confetti(120), i * 3000));
  } else if (s.rank <= 3) {
    timers.push(setTimeout(() => confetti(80), 400));
  }
}

const SHAPES = ['▲', '◆', '●', '■', '★', '♥'];

function showChoice(name) {
  const done = $('[data-done]');
  done.hidden = false;
  done.textContent = `Du svarte ${name}. Fasiten kommer når runden er over 🤞`;
}

function updateQuiz(s) {
  const q = s.quiz;
  if (q.done) {
    $('[data-choices]').hidden = true;
    if (q.choice != null) showChoice(q.options[q.choice]);
    else {
      $('[data-done]').hidden = false;
      $('[data-done]').textContent = 'Du ble med midt i runden – du kan svare på neste bart.';
    }
  }
  stopTimer();
  stopTimer = countdown(app, q.remainingMs, q.timeLimit * 1000);
}

// Spins the [data-count] number up after a short pause.
function spin(from, to, delay) {
  let stopCount = () => {};
  const id = setTimeout(() => (stopCount = countUp($('[data-count]'), from, to, 1500)), delay);
  stopTimer = () => (clearTimeout(id), stopCount());
}

function updateQuestion(s) {
  const r = s.round;
  $('[data-score]').textContent = `${s.score} poeng`;
  $('[data-board]').innerHTML = board(r.answers, 'mini-board');
  $('[data-guess]').hidden = r.done;
  const done = $('[data-done]');
  done.hidden = !r.done;
  done.textContent = r.answer
    ? `Du svarte «${r.answer.guess}». Fasiten kommer når runden er over 🤞`
    : 'Du ble med midt i runden – du kan svare i neste runde.';
  stopTimer();
  stopTimer = countdown(app, r.remainingMs, r.timeLimit * 1000);
}

function toast(text, tone) {
  const el = $('[data-toast]');
  if (!el) return;
  el.textContent = text;
  el.className = `toast ${tone}`;
  void el.offsetWidth; // restart the transition
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 1800);
}
