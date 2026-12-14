// Imports a survey CSV as a game: `npm run import data/julekveld.csv ["Title"]`
//
// Columns: Spørsmål, Svar, Antall, Godta også (optional, comma separated).
// Only the top MAX_ANSWERS (8) answers per question are kept, and points are
// each answer's share of the votes for those answers, in percent.
// Answers like "Hjemme alene / Home Alone" or "Vegetar (nøttestek…)" also
// accept each "/" part and the text without the parentheses.
// Re-running replaces the game with the same id (the file name).
import fs from 'node:fs/promises';
import path from 'node:path';
import * as store from '../lib/store.js';

const { MAX_ANSWERS } = store;

const [file, title] = process.argv.slice(2);
if (!file) {
  console.error('Bruk: npm run import <fil.csv> ["Tittel"]');
  process.exit(1);
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') cell += c, i++;
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') row.push(cell), (cell = '');
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      rows.push([...row, cell]);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

const autoAliases = (text) => {
  const plain = text.replace(/\s*\([^)]*\)/g, '').trim();
  const parts = plain.split('/').map((s) => s.trim());
  return [plain, ...(parts.length > 1 ? parts : [])].filter((s) => s && s !== text);
};

const rows = parseCsv(await fs.readFile(file, 'utf8')).slice(1);
const questions = new Map();
for (const [q, text, count, aliases = ''] of rows) {
  if (!q?.trim() || !text?.trim()) continue;
  if (!questions.has(q.trim())) questions.set(q.trim(), []);
  questions.get(q.trim()).push({
    text: text.trim(),
    count: Number(count) || 0,
    aliases: [...autoAliases(text.trim()), ...aliases.split(',').map((s) => s.trim())].filter(Boolean),
  });
}

const id = path.basename(file, path.extname(file));
const game = await store.saveGame({
  id,
  title: title || id.charAt(0).toUpperCase() + id.slice(1),
  questions: [...questions].map(([text, all]) => {
    // Most votes first; ties keep the CSV order.
    const answers = all.toSorted((a, b) => b.count - a.count).slice(0, MAX_ANSWERS);
    const total = answers.reduce((n, a) => n + a.count, 0) || 1;
    return {
      text,
      timeLimit: 30,
      answers: answers.map((a) => ({
        text: a.text,
        points: Math.max(1, Math.round((a.count / total) * 100)),
        aliases: [...new Set(a.aliases)],
      })),
    };
  }),
});
console.log(`Importerte «${game.title}» (${game.questions.length} spørsmål) som id "${game.id}"`);
