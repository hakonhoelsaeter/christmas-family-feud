const STOP_WORDS = new Set(['en', 'ei', 'et', 'den', 'det', 'de', 'min', 'mi', 'mitt', 'mine', 'din', 'di', 'ditt', 'dine', 'noe', 'noen', 'å']);

// Naive Norwegian stemming so "hund", "hunden", "hunder" and "hundene" match.
const SUFFIXES = ['ene', 'ane', 'er', 'en', 'et', 'a'];
const stem = (w) => {
  if (w.length <= 4) return w;
  const suffix = SUFFIXES.find((s) => w.endsWith(s) && w.length - s.length >= 3);
  return suffix ? w.slice(0, -suffix.length) : w;
};

// Reduces a guess or answer to a comparable key: lowercase, no punctuation,
// no filler words, stemmed, no spaces. æ/ø/å are kept as distinct letters.
export function toKey(text) {
  return String(text ?? '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !STOP_WORDS.has(w))
    .map(stem)
    .join('');
}

// How many typos we forgive, based on answer length.
const tolerance = (len) => (len <= 3 ? 0 : len <= 6 ? 1 : 2);

function levenshtein(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

// Returns the index of the answer the guess matches best, or -1.
export function findMatch(guess, answers) {
  const g = toKey(guess);
  if (!g) return -1;
  let best = -1;
  let bestDist = Infinity;
  answers.forEach((answer, i) => {
    for (const variant of [answer.text, ...answer.aliases]) {
      const v = toKey(variant);
      if (!v) continue;
      const d = levenshtein(g, v);
      if (d <= tolerance(v.length) && d < bestDist) {
        best = i;
        bestDist = d;
      }
    }
  });
  return best;
}
