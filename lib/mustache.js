// "Hvem sin bart?" – a Kahoot-style bonus round after the last question.
// Each "<Name> bart" picture in mustaches/ is one question (e.g. "Magnus Ouren
// bart.png"), revealed with "<Name> vanlig" if there is one. Three made-up
// Norwegian names are added as wrong options.
import fs from 'node:fs';
import path from 'node:path';

export const MUSTACHE_DIR = path.join(import.meta.dirname, '..', 'mustaches');
export const MUSTACHE_POINTS = 50;
export const MUSTACHE_TIME = 20;

const FIRST_NAMES = [
  'Ola', 'Per', 'Lars', 'Knut', 'Bjørn', 'Eirik', 'Jonas', 'Henrik', 'Sindre', 'Kristoffer',
  'Anders', 'Morten', 'Geir', 'Trond', 'Arne', 'Odd', 'Svein', 'Terje', 'Øyvind', 'Marius',
  'Petter', 'Thomas', 'Jørgen', 'Vegard', 'Fredrik', 'Espen', 'Stian', 'Torstein', 'Halvard', 'Gunnar',
];
const LAST_NAMES = [
  'Hansen', 'Johansen', 'Olsen', 'Larsen', 'Andersen', 'Pedersen', 'Nilsen', 'Kristiansen', 'Jensen', 'Karlsen',
  'Berg', 'Haugen', 'Hagen', 'Bakken', 'Dahl', 'Lie', 'Moen', 'Halvorsen', 'Solberg', 'Strand',
];

const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// Decoys look like the real name: a full name gets full names back.
function decoys(name, count = 3) {
  const fullName = name.includes(' ');
  const taken = new Set([name.toLowerCase()]);
  const out = [];
  while (out.length < count) {
    const candidate = fullName ? `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}` : pick(FIRST_NAMES);
    if (taken.has(candidate.toLowerCase())) continue;
    taken.add(candidate.toLowerCase());
    out.push(candidate);
  }
  return out;
}

// Optional set-up in data/mustaches.json: the order of the pictures, the full
// name shown for each, and its wrong names (up to MAX_WRONG; three if unset). Pictures not listed there
// come last, in random order, with made-up names.
const CONFIG_FILE = path.join(import.meta.dirname, '..', 'data', 'mustaches.json');
const MAX_WRONG = 5; // six options at most – that's how many colours/shapes there are

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') console.error(`Kunne ikke lese ${CONFIG_FILE}:`, err.message);
    return [];
  }
}

// The mustache questions for one game (empty if there are no pictures).
// "<Name> bart.png" is the question; "<Name> vanlig.jpg" (optional) is the
// normal photo shown when the answer is revealed. The right answer's place
// among the four options is shuffled every game.
export function mustacheQuiz() {
  let files;
  try {
    files = fs.readdirSync(MUSTACHE_DIR).filter((f) => /\.(png|jpe?g|webp|gif)$/i.test(f));
  } catch {
    return [];
  }
  const people = new Map();
  for (const file of files) {
    const match = path.parse(file).name.match(/^(.*?)\s+(bart|vanlig)$/i);
    if (!match) continue;
    const [, name, kind] = match;
    const key = name.trim().toLowerCase();
    if (!people.has(key)) people.set(key, { name: name.trim() });
    people.get(key)[kind.toLowerCase() === 'bart' ? 'image' : 'photo'] = `/mustaches/${encodeURIComponent(file)}`;
  }

  const items = [];
  for (const entry of readConfig()) {
    const key = String(entry.picture ?? '').trim().toLowerCase();
    const person = people.get(key);
    if (!person?.image) {
      console.error(`Fant ikke bildet «${entry.picture} bart» i ${MUSTACHE_DIR}`);
      continue;
    }
    people.delete(key);
    const name = entry.name || person.name;
    const wrong = Array.isArray(entry.wrong) && entry.wrong.length ? entry.wrong.slice(0, MAX_WRONG) : decoys(name);
    items.push({ ...person, name, wrong });
  }
  const rest = shuffle([...people.values()].filter((p) => p.image)).map((p) => ({ ...p, wrong: decoys(p.name) }));

  return [...items, ...rest].map(({ name, image, photo = null, wrong }) => {
    const options = shuffle([name, ...wrong]);
    return { image, photo, name, options, correct: options.indexOf(name) };
  });
}
