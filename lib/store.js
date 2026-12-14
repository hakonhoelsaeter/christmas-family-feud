import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const FILE = path.join(import.meta.dirname, '..', 'data', 'games.json');
export const MAX_ANSWERS = 8;

// Serialize writes so concurrent saves can't clobber each other.
let queue = Promise.resolve();
const locked = (fn) => {
  const run = queue.then(fn);
  queue = run.catch(() => {});
  return run;
};

async function readAll() {
  try {
    return JSON.parse(await fs.readFile(FILE, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

async function writeAll(games) {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  await fs.writeFile(`${FILE}.tmp`, JSON.stringify(games, null, 2));
  await fs.rename(`${FILE}.tmp`, FILE);
}

export const listGames = () => readAll();

export async function getGame(id) {
  return (await readAll()).find((g) => g.id === id);
}

export const saveGame = (game) =>
  locked(async () => {
    const games = await readAll();
    const clean = sanitize(game);
    const i = games.findIndex((g) => g.id === clean.id);
    if (i >= 0) games[i] = clean;
    else games.push(clean);
    await writeAll(games);
    return clean;
  });

export const deleteGame = (id) =>
  locked(async () => {
    const games = await readAll();
    await writeAll(games.filter((g) => g.id !== id));
  });

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const str = (v, max) => String(v ?? '').trim().slice(0, max);

function sanitize(game) {
  return {
    id: game.id || crypto.randomUUID(),
    title: str(game.title, 100) || 'Untitled game',
    questions: (game.questions ?? [])
      .map((q) => ({
        text: str(q.text, 200),
        timeLimit: clamp(Math.round(Number(q.timeLimit)) || 30, 10, 120),
        answers: (q.answers ?? [])
          .map((a) => ({
            text: str(a.text, 60),
            points: clamp(Math.round(Number(a.points)) || 0, 0, 100),
            aliases: (Array.isArray(a.aliases) ? a.aliases : String(a.aliases ?? '').split(','))
              .map((s) => str(s, 60))
              .filter(Boolean)
              .slice(0, 20),
          }))
          .filter((a) => a.text)
          .slice(0, MAX_ANSWERS)
          .sort((a, b) => b.points - a.points),
      }))
      .filter((q) => q.text && q.answers.length),
  };
}
