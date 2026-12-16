import { $, board, confetti, countdown, countUp, esc, FINAL_REVEAL_MS, reloadOnRestart, reloadPage, reorder, roundLabel, roundName } from './common.js';
import { fireworks, playAnswer, runEffect, sleigh } from './effects.js';
import { holdMusic, isLocked, isMusicOn, isMuted, restartMusic, setMusicOn, setMuted, sfx, startMusic, unlock } from './sound.js';

const socket = io();
reloadOnRestart(socket);
startMusic();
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

let musicPin = null;

socket.on('host:state', (s) => {
  // A new game starts the music over from Jingle Bells.
  if (s.phase === 'lobby' && s.pin !== musicPin) restartMusic();
  musicPin = s.pin;
  state = s;
  const key =
    s.phase === 'lobby'
      ? 'lobby'
      : `${s.phase}:${s.qIndex}:${s.question?.round}:${s.question?.over}:${s.quiz?.index}`;
  // A screen this page doesn't know means the page is older than the server.
  if (!screens[s.phase]) return reloadPage();
  if (key !== screenKey || s.phase === 'lobby') {
    const prevPhase = screenKey?.split(':')[0];
    screenKey = key;
    runCleanups();
    screens[s.phase](s, prevPhase);
  } else if (s.phase === 'question') {
    updateQuestion(s);
  } else if (s.phase === 'quiz') {
    updateQuiz(s);
  }
  renderControls(s);
});

const screens = {
  lobby(s) {
    if (s.players.length > (screens.lobby.count ?? Infinity)) sfx('blipUp');
    screens.lobby.count = s.players.length;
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
    const q = s.question;
    app.innerHTML = `
      <div class="round">
        <div class="round-top">
          ${pills(s)}
          <span class="timer" data-timer></span>
        </div>
        <div class="timebar"><div data-bar></div></div>
        <h1 class="q-text">${esc(q.text)}</h1>
        ${board(q.answers, 'board', { showBy: true })}
        <p class="round-status" data-status></p>
      </div>`;
    sfx('start');
    updateQuestion(s);
  },

  roundEnd(s, prevPhase) {
    const q = s.question;
    if (prevPhase === 'question') sfx('gong');
    const left = q.answers.filter((a) => !a.shown).length;
    // Flip new answers from the bottom up for suspense. Answers a team found
    // get their full reveal animation; ones nobody found get a short burst.
    const schedule = [];
    let at = 500;
    q.answers
      .map((a, i) => ({ ...a, i }))
      .filter((a) => a.isNew)
      .reverse()
      .forEach((a) => {
        schedule.push({ ...a, at });
        at += a.missed ? 700 : 2300;
      });
    app.innerHTML = `
      <div class="round wide">
        <div class="round-top">
          ${pills(s)}
          <span class="pill">${q.over ? 'Fasit' : 'Runden er over!'}</span>
        </div>
        <h1 class="q-text">${esc(q.text)}</h1>
        <div class="round-body">
          ${board(q.answers, 'board', { holdNew: true, showBy: true })}
          ${summary(q.summary, at)}
        </div>
        <p class="round-status">${
          q.over
            ? ''
            : `${left} svar igjen – ${roundName(q.round + 1).toLowerCase()} med <strong>×${q.multiplier * 2}</strong> poeng!`
        }</p>
      </div>`;
    for (const a of schedule) {
      const tile = $(`[data-tile="${a.i}"]`, app);
      later(() => {
        tile.classList.add('flipped');
        if (!a.missed) sfx('ding');
      }, a.at);
      later(() => playAnswer(a.text, tile, { mini: a.missed }), a.at + 250);
    }
    // A blip as each team's card pops in: up for right, down for wrong.
    (q.summary ?? []).forEach((r, i) =>
      later(() => sfx(r.kind === 'correct' ? 'blipUp' : r.kind === 'none' ? 'blip' : 'blipDown'), at + i * 90),
    );
  },

  // Choreography: rows appear in the old order with old scores, the gains pop
  // in, scores spin up, then rows slide to their new places and the leader is
  // crowned with confetti.
  leaderboard(s) {
    const TOP = 10;
    const now = s.leaderboard.filter((p) => p.rank <= TOP || (p.prevRank ?? Infinity) <= TOP);
    const before = [...now].sort(
      (a, b) => (a.prevRank ?? Infinity) - (b.prevRank ?? Infinity) || a.rank - b.rank,
    );
    app.innerHTML = `
      <div class="leaderboard">
        <h1 class="lb-title">Poengtavle</h1>
        <ol class="lb">${before
          .map(
            (p, i) => `<li data-id="${esc(p.id)}" style="--i:${i}">
              <span class="rank">${p.prevRank ?? '–'}</span>
              <span class="name">${esc(p.name)}${movement(p)}</span>
              <span class="gain">${p.roundPoints ? `+${p.roundPoints}` : ''}</span>
              <span class="score">${p.score - p.roundPoints}</span>
            </li>`,
          )
          .join('')}</ol>
      </div>`;

    const list = $('.lb', app);
    const rows = new Map([...list.children].map((li) => [li.dataset.id, li]));
    const gainsAt = 500 + before.length * 90;
    const countAt = gainsAt + 700;
    const COUNT_MS = 1800;
    const reorderAt = countAt + COUNT_MS + 400;

    const gainers = now.filter((p) => p.roundPoints);
    later(() => {
      list.classList.add('show-gain');
      gainers.forEach((p, i) => sfx('blipUp', { at: i * 0.07 }));
    }, gainsAt);
    later(() => {
      if (gainers.length) for (let k = 0; k < COUNT_MS / 70; k++) sfx('tick', { at: k * 0.07 });
      for (const p of now) {
        if (!p.roundPoints) continue;
        const li = rows.get(p.id);
        li.classList.add('counting');
        cleanups.push(
          countUp($('.score', li), p.score - p.roundPoints, p.score, COUNT_MS, () => {
            li.classList.remove('counting');
            li.classList.add('counted');
          }),
        );
      }
    }, countAt);
    later(() => {
      reorder(list, now.map((p) => rows.get(p.id)));
      for (const p of now) {
        const li = rows.get(p.id);
        $('.rank', li).textContent = p.rank;
        li.classList.toggle('leader', p.rank === 1);
        li.classList.toggle('out', p.rank > TOP);
      }
      list.classList.add('reordered');
      sfx('whoosh');
    }, reorderAt);
    later(() => {
      confetti(90);
      sfx('tada');
    }, reorderAt + 700);
  },

  quizIntro(s) {
    app.innerHTML = `
      <div class="quiz-intro">
        <p class="quiz-kicker">Bonusrunde!</p>
        <h1>Hvem sin bart?</h1>
        <div class="quiz-stache">🥸</div>
        <p class="quiz-rules">Se på barten og velg riktig navn på mobilen.<br>
          <strong>${s.quiz.points} poeng</strong> per riktig svar – ${s.quiz.total} barter.</p>
      </div>`;
    later(() => {
      confetti(100);
      sfx('jingleBells');
    }, 400);
  },

  quiz(s) {
    const q = s.quiz;
    app.innerHTML = `
      <div class="round quiz">
        <div class="round-top">
          <span class="pill hot">Hvem sin bart? ${q.index + 1} / ${q.total}</span>
          <span class="pill">${q.points} poeng</span>
          <span class="timer" data-timer></span>
        </div>
        <div class="timebar"><div data-bar></div></div>
        <img class="quiz-image" src="${esc(q.image)}" alt="Bart nummer ${q.index + 1}">
        ${quizOptions(q)}
        <p class="round-status" data-status></p>
      </div>`;
    // Load the reveal photo now so it's ready the moment the answer is shown.
    if (q.photo) new Image().src = q.photo;
    sfx('start');
    updateQuiz(s);
  },

  quizReveal(s) {
    const q = s.quiz;
    app.innerHTML = `
      <div class="round quiz revealed">
        <div class="round-top">
          <span class="pill hot">Hvem sin bart? ${q.index + 1} / ${q.total}</span>
          <span class="pill">Fasit</span>
        </div>
        <div class="quiz-answer">
          ${
            q.photo
              ? `<div class="reveal-pics">
                  <img class="quiz-image small" src="${esc(q.image)}" alt="${esc(q.name)} sin bart">
                  <span class="reveal-arrow">➜</span>
                  <img class="quiz-photo" src="${esc(q.photo)}" alt="${esc(q.name)}">
                </div>`
              : `<img class="quiz-image" src="${esc(q.image)}" alt="${esc(q.name)} sin bart">`
          }
          <h1>Det var <span>${esc(q.name)}</span> sin bart!</h1>
        </div>
        ${quizOptions(q)}
      </div>`;
    sfx('drumroll', { dur: 0.6 });
    sfx('crash', { at: 0.6 });
    sfx('tada', { at: 0.65 });
    later(() => confetti(120), 700);
  },

  // The grand finale: 3rd and 2nd rise, the lights go down for a drumroll,
  // and then the winner explodes onto the screen with fireworks, confetti,
  // a sleigh, a fanfare and Jingle Bells.
  final(s) {
    const [first, second, third] = s.leaderboard;
    const T = { third: 400, second: 2600, suspense: 4900, winner: FINAL_REVEAL_MS };
    const spot = (p, place) =>
      p
        ? `<div class="podium-spot p${place}">
            <div class="podium-name">${esc(p.name)}</div>
            <div class="podium-score"><span data-podium="${place}">0</span> poeng</div>
            <div class="podium-block">${place}</div>
          </div>`
        : '<div></div>';
    app.innerHTML = `
      <div class="final">
        <h1>🏆 ${esc(s.title)}</h1>
        <div class="podium">${spot(second, 2)}${spot(first, 1)}${spot(third, 3)}</div>
        ${
          s.leaderboard.length > 3
            ? `<ol class="rest" start="4" style="--base:${(T.winner + 6000) / 1000}s">${s.leaderboard
                .slice(3)
                .map((p, i) => `<li style="--i:${i}"><span>${esc(p.name)}</span><span>${p.score}</span></li>`)
                .join('')}</ol>`
            : ''
        }
      </div>
      <div class="final-dim"></div>
      <div class="spotlights"><i></i><i></i><i></i></div>
      <p class="suspense-text">Og vinneren er …</p>
      ${
        first
          ? `<div class="winner-splash">
              <div class="ws-crown">👑</div>
              <div class="ws-label">Vinneren er</div>
              <div class="ws-name">${esc(first.name)}</div>
              <div class="ws-score">${first.score} poeng</div>
            </div>`
          : ''
      }`;
    cleanups.push(() => document.body.classList.remove('party'));

    // Silence the background music for the whole show, then bring it back.
    holdMusic(true);
    cleanups.push(() => holdMusic(false));
    later(() => holdMusic(false), T.winner + 32000);

    const reveal = (place, p) => {
      $(`.p${place}`, app)?.classList.add('show');
      cleanups.push(countUp($(`[data-podium="${place}"]`, app), 0, p.score, 1200));
    };
    if (third)
      later(() => {
        reveal(3, third);
        sfx('tada');
        confetti(40);
      }, T.third);
    if (second)
      later(() => {
        reveal(2, second);
        sfx('tada');
        sfx('jingle', { at: 0.3 });
        confetti(70);
      }, T.second);
    if (!first) return;

    later(() => {
      app.classList.add('suspense');
      sfx('drumroll', { dur: (T.winner - T.suspense) / 1000 });
    }, T.suspense);

    later(() => {
      app.classList.remove('suspense');
      document.body.classList.add('party');
      reveal(1, first);
      $('.p1', app).classList.add('winner');
      $('.winner-splash', app).classList.add('show');
      sfx('crash');
      sfx('explosion');
      sfx('fanfare', { at: 0.2 });
      runEffect('✨ ⭐ 🎉', ['flash', '#fff6c0'], ['shake'], ['burst', 60]);
      confetti(320);
      cleanups.push(
        fireworks({ duration: 30000, rate: 380, onBurst: () => Math.random() < 0.7 && sfx('firework') }),
      );
    }, T.winner);
    later(() => sleigh(), T.winner + 2200);
    later(() => sfx('jingleBells'), T.winner + 2600);
    later(() => $('.winner-splash', app).classList.add('hide'), T.winner + 5200);
    later(() => runEffect('🎁 🎄 ⭐ ❄️ 🍬 🎅', ['rain', 60]), T.winner + 5600);
    for (let i = 1; i <= 7; i++) later(() => confetti(140), T.winner + 1500 + i * 3500);
    later(() => sleigh(), T.winner + 16000);
    later(() => sfx('tada'), T.winner + 16000);
  },
};

const pills = (s) => {
  const q = s.question;
  return `<span class="pill">Spørsmål ${s.qIndex + 1} / ${s.total}</span>
    <span class="pill${q.multiplier > 1 ? ' hot' : ''}">${roundLabel(q, s.qIndex)}</span>`;
};

// What each team answered this round: one coloured card per team. Shown
// once the board has finished flipping.
const SUMMARY_BADGE = {
  correct: (r) => `+${r.points}`,
  taken: () => 'Allerede tatt',
  wrong: () => '✕ Feil',
  none: () => 'Ikke svart',
};

function summary(rows, delayMs) {
  if (!rows?.length) return '';
  return `
    <section class="summary" style="--delay:${delayMs}ms">
      <h2>Dette svarte lagene</h2>
      <ol>${rows
        .map(
          (r, i) => `<li class="sum-card ${r.kind}" style="--i:${i}">
            <span class="sum-name">${esc(r.name)}</span>
            <span class="sum-answer">${r.answer ? `«${esc(r.answer)}»` : '—'}</span>
            ${r.typed ? `<span class="sum-typed">skrev «${esc(r.typed)}»</span>` : ''}
            <span class="sum-badge">${SUMMARY_BADGE[r.kind](r)}</span>
          </li>`,
        )
        .join('')}</ol>
    </section>`;
}

// The four Kahoot-style options. After the reveal: who picked each one.
const SHAPES = ['▲', '◆', '●', '■', '★', '♥'];
function quizOptions(q) {
  return `<ol class="quiz-options${q.options.length > 4 ? ' many' : ''}">${q.options
    .map((name, i) => {
      const state = q.correct == null ? '' : i === q.correct ? ' right' : ' wrong';
      const by = q.pickedBy?.[i];
      return `<li class="opt o${i}${state}" style="--i:${i}">
        <span class="shape">${SHAPES[i]}</span>
        <span class="opt-name">${esc(name)}</span>
        ${
          by
            ? `<span class="opt-count">${by.length}</span>
               <span class="opt-by">${by.length ? esc(by.join(', ')) : '–'}${
                 i === q.correct && by.length ? ` · +${q.points}` : ''
               }</span>`
            : ''
        }
      </li>`;
    })
    .join('')}</ol>`;
}

function updateQuiz(s) {
  $('[data-status]', app).textContent = `${s.quiz.doneCount} av ${s.players.length} spillere har svart`;
  runCleanups();
  cleanups.push(countdown(app, s.quiz.remainingMs, s.quiz.timeLimit * 1000, lastSeconds));
}

function updateQuestion(s) {
  const q = s.question;
  $('[data-status]', app).textContent = `${q.doneCount} av ${s.players.length} spillere har svart`;
  runCleanups();
  cleanups.push(countdown(app, q.remainingMs, q.timeLimit * 1000, lastSeconds));
}

// Ticking through the last five seconds.
const lastSeconds = (n) => n > 0 && n <= 5 && sfx('tock');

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
    roundEnd: !s.question?.over
      ? `${roundName(s.question?.round + 1)} (×${s.question?.multiplier * 2})`
      : s.isLast
        ? 'Resultater'
        : 'Poengtavle',
    leaderboard: { question: 'Neste spørsmål', quiz: 'Bonusrunde: Hvem sin bart?', final: 'Resultater' }[s.nextUp],
    quizIntro: 'Start bonusrunden',
    quiz: 'Avslutt runden',
    quizReveal: s.quiz && s.quiz.index < s.quiz.total - 1 ? 'Neste bart' : 'Resultater',
    final: 'Tilbake til spill',
  };
  const canSkip = (s.phase === 'roundEnd' && !s.question.over) || s.phase === 'quizIntro';
  const skipLabel = s.phase === 'quizIntro' ? 'Hopp over bonusrunden ⏭' : 'Hopp til neste spørsmål ⏭';
  controls.hidden = false;
  controls.innerHTML = `
    <span class="ctl-info">
      ${soundButton()}
      PIN <strong>${s.pin}</strong> · ${s.players.length} spillere
    </span>
    <span class="ctl-buttons">
      ${canSkip ? `<button class="btn ghost" data-skip title="Snarvei: S">${skipLabel}</button>` : ''}
      <button class="btn primary" data-next ${s.phase === 'lobby' && !s.players.length ? 'disabled' : ''}>
        ${labels[s.phase]} →
      </button>
    </span>`;
  $('[data-next]', controls).onclick = next;
  if (canSkip) $('[data-skip]', controls).onclick = skip;
  $('[data-sound]', controls).onclick = toggleSound;
  $('[data-music]', controls).onclick = toggleMusic;
}

// Browsers keep sound off until the page is clicked, so the button doubles
// as "turn sound on" until then.
function soundButton() {
  const [icon, label] = isMuted() ? ['🔇', 'Lyd av'] : isLocked() ? ['🔈', 'Slå på lyd'] : ['🔊', 'Lyd på'];
  return `<button class="btn ghost sound-btn${!isMuted() && isLocked() ? ' nudge' : ''}" data-sound
    title="Lyd (snarvei: M)">${icon} ${label}</button>
    <button class="btn ghost sound-btn" data-music title="Bakgrunnsmusikk">🎵 ${isMusicOn() ? 'Musikk på' : 'Musikk av'}</button>`;
}

function toggleMusic() {
  unlock();
  setMusicOn(!isMusicOn());
  if (state) renderControls(state);
}

function toggleSound() {
  if (isLocked() && !isMuted()) unlock();
  else setMuted(!isMuted());
  if (!isMuted()) setTimeout(() => sfx('jingle'), 50);
  // The audio engine starts asynchronously; refresh the label once it has.
  setTimeout(() => state && renderControls(state), 150);
}

// Ends the question without more bonus rounds (the rest of the board is
// revealed), or skips the mustache round from its intro.
function skip() {
  const ok = (state?.phase === 'roundEnd' && !state.question.over) || state?.phase === 'quizIntro';
  if (!ok) return;
  socket.emit('host:skip', {}, (res) => res.error && alert(res.error));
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
  if (e.key === 's' || e.key === 'S') skip();
  if (e.key === 'm' || e.key === 'M') toggleSound();
});
