import { $, esc } from './common.js';

const MAX_ANSWERS = 8;
const list = $('#game-list');
const editor = $('#editor');

let games = [];
let current = null;
let dirty = false;

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
  return res.status === 204 ? null : res.json();
}

async function loadGames() {
  games = await api('GET', '/api/games');
  renderList();
}

function renderList() {
  list.innerHTML =
    games
      .map(
        (g) => `<li><button class="${current?.id === g.id ? 'active' : ''}" data-id="${esc(g.id)}">
          <span>${esc(g.title)}</span><small>${g.questions.length}</small></button></li>`,
      )
      .join('') || '<li class="muted">Ingen spill ennå</li>';
}

const confirmDiscard = () => !dirty || confirm('Forkaste endringer som ikke er lagret?');

// Editor rows always show 8 answer slots; aliases are edited as a comma list.
const pad = (answers) => {
  const rows = answers.map((a) => ({ text: a.text, points: a.points, aliases: (a.aliases ?? []).join(', ') }));
  while (rows.length < MAX_ANSWERS) rows.push({ text: '', points: '', aliases: '' });
  return rows;
};
const blankQuestion = () => ({ text: '', timeLimit: 30, answers: pad([]) });

function open(game, isNew = false) {
  current = { ...game, questions: game.questions.map((q) => ({ ...q, answers: pad(q.answers) })) };
  dirty = isNew;
  renderList();
  renderEditor();
}

const sumText = (q) => {
  const sum = q.answers.reduce((n, a) => n + (Number(a.points) || 0), 0);
  return `Sum poeng: ${sum}`;
};

function renderEditor() {
  if (!current) {
    editor.innerHTML = '<div class="empty muted">Velg et spill eller lag et nytt.</div>';
    return;
  }
  editor.innerHTML = `
    <div class="editor-head">
      <input class="title-input" data-field="title" value="${esc(current.title)}" placeholder="Navn på spillet">
      <div class="actions">
        ${
          current.id
            ? `<a class="btn ghost" href="/host?game=${esc(current.id)}">Start ▶</a>
               <button class="btn danger" data-action="delete">Slett</button>`
            : ''
        }
        <button class="btn primary" data-action="save">Lagre</button>
      </div>
    </div>
    <p class="status" data-status></p>
    ${current.questions.map(questionCard).join('')}
    <button class="btn ghost wide" data-action="add">+ Legg til spørsmål</button>`;
}

function questionCard(q, qi) {
  const last = current.questions.length - 1;
  return `
    <section class="q-card">
      <header>
        <h3>Spørsmål ${qi + 1}</h3>
        <div class="icons">
          <button class="icon" data-action="up" data-q="${qi}" ${qi === 0 ? 'disabled' : ''} title="Flytt opp">↑</button>
          <button class="icon" data-action="down" data-q="${qi}" ${qi === last ? 'disabled' : ''} title="Flytt ned">↓</button>
          <button class="icon" data-action="remove" data-q="${qi}" title="Slett spørsmål">✕</button>
        </div>
      </header>
      <textarea data-q="${qi}" data-field="text" rows="2"
        placeholder="Nevn noe folk gjør rett etter at de har våknet">${esc(q.text)}</textarea>
      <label class="inline">Tidsfrist
        <input type="number" min="10" max="120" data-q="${qi}" data-field="timeLimit" value="${esc(q.timeLimit)}"> sekunder
      </label>
      <div class="answers">
        <div class="answers-head"><span>#</span><span>Svar</span><span>Poeng</span><span>Godta også (kommaseparert)</span></div>
        ${q.answers
          .map(
            (a, ai) => `
          <div class="answer-row">
            <span class="num">${ai + 1}</span>
            <input data-q="${qi}" data-a="${ai}" data-field="text" value="${esc(a.text)}" placeholder="Svar">
            <input type="number" min="0" max="100" data-q="${qi}" data-a="${ai}" data-field="points"
              value="${esc(a.points)}" placeholder="0">
            <input data-q="${qi}" data-a="${ai}" data-field="aliases" value="${esc(a.aliases)}"
              placeholder="synonymer, skrivemåter">
          </div>`,
          )
          .join('')}
      </div>
      <p class="sum" data-sum="${qi}">${sumText(q)}</p>
    </section>`;
}

function toPayload() {
  return {
    title: current.title.trim(),
    questions: current.questions.map((q) => ({
      text: q.text.trim(),
      timeLimit: Number(q.timeLimit) || 30,
      answers: q.answers
        .filter((a) => a.text.trim())
        .map((a) => ({
          text: a.text.trim(),
          points: Number(a.points) || 0,
          aliases: a.aliases.split(',').map((s) => s.trim()).filter(Boolean),
        })),
    })),
  };
}

function validate(game) {
  if (!game.title) return 'Gi spillet et navn';
  if (!game.questions.length) return 'Legg til minst ett spørsmål';
  for (const [i, q] of game.questions.entries()) {
    if (!q.text) return `Spørsmål ${i + 1} mangler tekst`;
    if (!q.answers.length) return `Spørsmål ${i + 1} trenger minst ett svar`;
  }
}

function status(text, tone) {
  const el = $('[data-status]', editor);
  el.textContent = text;
  el.className = `status ${tone}`;
}

const actions = {
  async save() {
    const payload = toPayload();
    const problem = validate(payload);
    if (problem) return status(problem, 'error');
    try {
      const saved = current.id
        ? await api('PUT', `/api/games/${current.id}`, payload)
        : await api('POST', '/api/games', payload);
      current = { id: saved.id };
      await loadGames();
      open(saved);
      status('Lagret ✓ (svarene er sortert etter poeng)', 'ok');
    } catch (err) {
      status(err.message, 'error');
    }
  },
  async delete() {
    if (!confirm(`Slette «${current.title}»? Dette kan ikke angres.`)) return;
    await api('DELETE', `/api/games/${current.id}`);
    current = null;
    dirty = false;
    await loadGames();
    renderEditor();
  },
  add() {
    current.questions.push(blankQuestion());
    dirty = true;
    renderEditor();
    editor.querySelector('.q-card:last-of-type textarea').focus();
  },
  remove(qi) {
    if (!confirm(`Slette spørsmål ${qi + 1}?`)) return;
    current.questions.splice(qi, 1);
    dirty = true;
    renderEditor();
  },
  up: (qi) => move(qi, -1),
  down: (qi) => move(qi, 1),
};

function move(qi, delta) {
  const qs = current.questions;
  [qs[qi], qs[qi + delta]] = [qs[qi + delta], qs[qi]];
  dirty = true;
  renderEditor();
}

editor.addEventListener('input', (e) => {
  const { q, a, field } = e.target.dataset;
  if (!field) return;
  const target = q === undefined ? current : a === undefined ? current.questions[q] : current.questions[q].answers[a];
  target[field] = e.target.value;
  dirty = true;
  if (q !== undefined) $(`[data-sum="${q}"]`, editor).textContent = sumText(current.questions[q]);
});

editor.addEventListener('click', (e) => {
  const button = e.target.closest('[data-action]');
  if (button) actions[button.dataset.action](Number(button.dataset.q));
});

list.addEventListener('click', (e) => {
  const button = e.target.closest('[data-id]');
  if (button && confirmDiscard()) open(structuredClone(games.find((g) => g.id === button.dataset.id)));
});

$('#new-game').onclick = () => confirmDiscard() && open({ title: '', questions: [blankQuestion()] }, true);

addEventListener('beforeunload', (e) => {
  if (dirty) e.preventDefault();
});

await loadGames();
renderEditor();
