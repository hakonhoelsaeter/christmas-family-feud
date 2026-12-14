import crypto from 'node:crypto';
import { findMatch, toKey } from './match.js';
import { MUSTACHE_POINTS, MUSTACHE_TIME, mustacheQuiz } from './mustache.js';

// A question is played over up to MAX_ROUNDS rounds. In each round every
// player gets exactly one answer, and nobody learns how it went until the
// round ends. While answers are left on the board a bonus round follows
// ("Bonusrunde", then "Bonus-bonusrunde"), each doubling the points.
export const MAX_ROUNDS = 3;

const newQuestionState = () => ({ found: new Set(), points: 0 });

// One live game:
//   lobby -> ((question -> roundEnd)+ -> leaderboard)*
//         -> quizIntro -> (quiz -> quizReveal)* -> leaderboard   (if there are mustaches)
//         -> final
export class Session {
  constructor({ pin, game, joinUrl, qr, onChange }) {
    Object.assign(this, { pin, game, joinUrl, qr, onChange });
    this.hostKey = crypto.randomUUID();
    this.phase = 'lobby';
    this.qIndex = -1;
    this.round = 0;
    // answer index -> { round, by: [player names] }
    this.taken = new Map();
    // "Hvem sin bart?" bonus round after the last question.
    this.quiz = mustacheQuiz();
    this.quizIndex = -1;
    this.players = new Map();
    this.endsAt = 0;
    this.timer = null;
    this.touchedAt = Date.now();
  }

  get question() {
    return this.game.questions[this.qIndex];
  }

  get isLastQuestion() {
    return this.qIndex === this.game.questions.length - 1;
  }

  get quizItem() {
    return this.quiz[this.quizIndex];
  }

  get quizPending() {
    return this.quiz.length > 0 && this.quizIndex === -1;
  }

  // Identifies the current answering round, for late joiners.
  get roundId() {
    return this.phase === 'quiz' ? `quiz:${this.quizIndex}` : `${this.qIndex}:${this.round}`;
  }

  get answering() {
    return this.phase === 'question' || this.phase === 'quiz';
  }

  get multiplier() {
    return 2 ** (this.round - 1);
  }

  // True once the board is cleared, the last round is played, or the host
  // skipped the remaining bonus rounds.
  get questionOver() {
    return (
      this.phase === 'roundEnd' &&
      (this.skipped || this.round >= MAX_ROUNDS || this.taken.size === this.question.answers.length)
    );
  }

  changed() {
    this.touchedAt = Date.now();
    this.onChange(this);
  }

  dispose() {
    clearTimeout(this.timer);
  }

  addPlayer(name) {
    name = String(name ?? '').trim().slice(0, 20);
    if (!name) throw new Error('Velg et kallenavn');
    if (this.phase === 'final') throw new Error('Dette spillet er ferdig');
    const taken = [...this.players.values()].some((p) => p.name.toLowerCase() === name.toLowerCase());
    if (taken) throw new Error('Det kallenavnet er tatt');
    const player = {
      id: crypto.randomUUID(),
      name,
      score: 0,
      prevRank: null,
      online: 0,
      q: newQuestionState(),
      answer: null,
      choice: null,
      // Joining mid-round (e.g. under a new nickname) doesn't give an extra
      // answer: late players wait for the next round.
      lateFor: this.answering ? this.roundId : null,
    };
    this.players.set(player.id, player);
    return player;
  }

  removePlayer(id) {
    this.players.delete(id);
    if (!this.maybeEndRound()) this.changed();
  }

  setOnline(id, delta) {
    const p = this.players.get(id);
    if (!p) return;
    p.online = Math.max(0, p.online + delta);
    if (!this.maybeEndRound()) this.changed();
  }

  // What the leaderboard leads to.
  get nextUp() {
    if (!this.isLastQuestion) return 'question';
    return this.quizPending ? 'quiz' : 'final';
  }

  next() {
    switch (this.phase) {
      case 'lobby':
        if (!this.players.size) throw new Error('Vent til minst én spiller har blitt med');
        return this.startQuestion(0);
      case 'question':
      case 'quiz':
        return this.endRound();
      case 'roundEnd':
        if (!this.questionOver) return this.startRound(this.round + 1);
        return this.setPhase(this.nextUp === 'final' ? 'final' : 'leaderboard');
      case 'leaderboard':
        if (this.nextUp === 'question') return this.startQuestion(this.qIndex + 1);
        if (this.nextUp === 'quiz') return this.startQuizIntro();
        return this.setPhase('final');
      case 'quizIntro':
        return this.startQuiz(0);
      case 'quizReveal':
        if (this.quizIndex < this.quiz.length - 1) return this.startQuiz(this.quizIndex + 1);
        return this.setPhase('leaderboard');
    }
  }

  // Host override: after a round, drop the remaining bonus rounds and reveal
  // the rest; on the mustache intro, skip that round altogether.
  skipQuestion() {
    if (this.phase === 'quizIntro') {
      this.quizIndex = this.quiz.length;
      return this.setPhase('final');
    }
    if (this.phase !== 'roundEnd' || this.questionOver) return;
    this.skipped = true;
    this.changed();
  }

  startQuizIntro() {
    // The leaderboard after the mustache round shows its gains as one block.
    this.ranked().forEach((p, rank) => {
      p.prevRank = rank + 1;
      p.q = newQuestionState();
    });
    this.setPhase('quizIntro');
  }

  startQuiz(i) {
    this.quizIndex = i;
    for (const p of this.players.values()) p.choice = null;
    const ms = MUSTACHE_TIME * 1000;
    this.endsAt = Date.now() + ms;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.endRound(), ms);
    this.setPhase('quiz');
  }

  choose(playerId, index) {
    const p = this.players.get(playerId);
    if (!p || this.phase !== 'quiz') return { result: 'closed' };
    if (this.isDone(p)) return { result: 'locked' };
    if (!Number.isInteger(index) || index < 0 || index >= this.quizItem.options.length) return { result: 'empty' };
    p.choice = index;
    if (!this.maybeEndRound()) this.changed();
    return { result: 'received' };
  }

  setPhase(phase) {
    this.phase = phase;
    this.changed();
  }

  startQuestion(i) {
    this.qIndex = i;
    this.taken = new Map();
    this.skipped = false;
    this.ranked().forEach((p, rank) => {
      p.prevRank = rank + 1;
      p.q = newQuestionState();
    });
    this.startRound(1);
  }

  startRound(round) {
    this.round = round;
    for (const p of this.players.values()) p.answer = null;
    const ms = this.question.timeLimit * 1000;
    this.endsAt = Date.now() + ms;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.endRound(), ms);
    this.setPhase('question');
  }

  // Points are only handed out when the round ends, so neither the score nor
  // the board gives away whether an answer was right.
  endRound() {
    if (this.phase === 'quiz') return this.endQuiz();
    if (this.phase !== 'question') return;
    clearTimeout(this.timer);
    for (const p of this.players.values()) {
      if (!p.answer?.points) continue;
      p.q.found.add(p.answer.index);
      p.q.points += p.answer.points;
      p.score += p.answer.points;
    }
    this.setPhase('roundEnd');
  }

  endQuiz() {
    clearTimeout(this.timer);
    for (const p of this.players.values()) {
      if (p.choice !== this.quizItem.correct) continue;
      p.q.points += MUSTACHE_POINTS;
      p.score += MUSTACHE_POINTS;
    }
    this.setPhase('quizReveal');
  }

  isDone(p) {
    if (p.lateFor === this.roundId) return true;
    return this.phase === 'quiz' ? p.choice !== null : p.answer !== null;
  }

  // Ends the round early once every connected player has answered.
  maybeEndRound() {
    if (!this.answering) return false;
    const active = [...this.players.values()].filter((p) => p.online > 0);
    if (!active.length || !active.every((p) => this.isDone(p))) return false;
    this.endRound();
    return true;
  }

  guess(playerId, text) {
    const p = this.players.get(playerId);
    if (!p || this.phase !== 'question') return { result: 'closed' };
    if (this.isDone(p)) return { result: 'locked' };
    if (!toKey(text)) return { result: 'empty' };

    // One answer per round, whatever it is: wrong answers and answers
    // already on the board from an earlier round count too, for 0 points.
    const answers = this.question.answers;
    const i = findMatch(text, answers);
    const prev = this.taken.get(i);
    if (i === -1) {
      p.answer = { index: -1, guess: text, text, points: 0 };
    } else if (prev && prev.round < this.round) {
      p.answer = { index: i, guess: text, text: answers[i].text, points: 0, alreadyTaken: true };
    } else {
      p.answer = { index: i, guess: text, text: answers[i].text, points: answers[i].points * this.multiplier };
      if (!prev) this.taken.set(i, { round: this.round, by: [] });
      this.taken.get(i).by.push(p.name);
    }
    if (!this.maybeEndRound()) this.changed();
    return { result: 'received' };
  }

  ranked() {
    return [...this.players.values()].sort((a, b) => b.score - a.score);
  }

  remainingMs() {
    return this.answering ? Math.max(0, this.endsAt - Date.now()) : 0;
  }

  get inRound() {
    return this.phase === 'question' || this.phase === 'roundEnd';
  }

  // Answers on the board: taken in earlier rounds, plus this round's once it
  // has ended, plus everything when the question is over.
  board(foundBy = () => false) {
    const ended = this.phase === 'roundEnd';
    const over = this.questionOver;
    return this.question.answers.map((a, i) => {
      const t = this.taken.get(i);
      const shown = Boolean((t && (t.round < this.round || ended)) || over);
      return {
        text: shown ? a.text : null,
        points: shown ? a.points : null,
        shown,
        // Tiles to flip now. After a skip, this round's answers are already up.
        isNew: Boolean(ended && ((over && !t) || (!this.skipped && t?.round === this.round))),
        missed: over && !t,
        found: shown && foundBy(i),
        takenBy: shown && t ? t.by : [],
        takenRound: shown && t ? t.round : null,
      };
    });
  }

  roundInfo() {
    const q = this.question;
    return {
      text: q.text,
      timeLimit: q.timeLimit,
      remainingMs: this.remainingMs(),
      round: this.round,
      maxRounds: MAX_ROUNDS,
      multiplier: this.multiplier,
      over: this.questionOver,
    };
  }

  // One row per player with what they answered this round, ordered by
  // answer: right answers in board order, then answers already taken, then
  // wrong ones (same guesses together), then players who didn't answer.
  roundSummary() {
    const rank = { correct: 0, taken: 1, wrong: 2, none: 3 };
    return [...this.players.values()]
      .map((p) => {
        const a = p.answer;
        const kind = !a ? 'none' : a.points ? 'correct' : a.alreadyTaken ? 'taken' : 'wrong';
        return {
          name: p.name,
          kind,
          answer: a ? a.text : null,
          // What they actually typed, when it differs from the board answer.
          typed: a && kind !== 'wrong' && toKey(a.guess) !== toKey(a.text) ? a.guess : null,
          points: a?.points ?? 0,
          order: a?.index ?? 0,
          key: a ? toKey(a.guess) : '',
        };
      })
      .sort(
        (x, y) =>
          rank[x.kind] - rank[y.kind] ||
          x.order - y.order ||
          x.key.localeCompare(y.key, 'no') ||
          x.name.localeCompare(y.name, 'no'),
      )
      .map(({ order, key, ...row }) => row);
  }

  get inQuiz() {
    return ['quizIntro', 'quiz', 'quizReveal'].includes(this.phase);
  }

  // The mustache question. The right answer and who picked what are only
  // included once it's revealed.
  quizInfo(players) {
    const item = this.quizItem;
    const revealed = this.phase === 'quizReveal';
    return {
      index: this.quizIndex,
      total: this.quiz.length,
      points: MUSTACHE_POINTS,
      timeLimit: MUSTACHE_TIME,
      remainingMs: this.remainingMs(),
      image: item?.image ?? null,
      // Only the big screen gets this early, so it can preload the photo.
      photo: item?.photo ?? null,
      options: item?.options ?? [],
      correct: revealed ? item.correct : null,
      name: revealed ? item.name : null,
      pickedBy: revealed ? item.options.map((_, i) => players.filter((p) => p.choice === i).map((p) => p.name)) : null,
    };
  }

  hostView() {
    const players = [...this.players.values()];
    return {
      pin: this.pin,
      title: this.game.title,
      phase: this.phase,
      qIndex: this.qIndex,
      total: this.game.questions.length,
      isLast: this.nextUp === 'final',
      nextUp: this.nextUp,
      joinUrl: this.joinUrl,
      qr: this.phase === 'lobby' ? this.qr : null,
      players: players.map((p) => ({ id: p.id, name: p.name, online: p.online > 0 })),
      question: this.inRound
        ? {
            ...this.roundInfo(),
            doneCount: players.filter((p) => this.isDone(p)).length,
            answers: this.board(),
            summary: this.phase === 'roundEnd' ? this.roundSummary() : null,
          }
        : null,
      quiz: this.inQuiz
        ? { ...this.quizInfo(players), doneCount: players.filter((p) => this.isDone(p)).length }
        : null,
      leaderboard: this.ranked().map((p, i) => ({
        id: p.id,
        name: p.name,
        score: p.score,
        roundPoints: p.q.points,
        rank: i + 1,
        prevRank: p.prevRank,
      })),
    };
  }

  playerView(p, ranked = this.ranked()) {
    return {
      phase: this.phase,
      title: this.game.title,
      name: p.name,
      score: p.score,
      rank: ranked.indexOf(p) + 1,
      playerCount: ranked.length,
      qIndex: this.qIndex,
      total: this.game.questions.length,
      roundPoints: p.q.points,
      round: this.inRound
        ? {
            ...this.roundInfo(),
            done: this.isDone(p),
            // Only what they typed until the round is over.
            answer: p.answer && this.phase === 'question' ? { guess: p.answer.guess } : p.answer,
            answers: this.board((i) => p.q.found.has(i)),
          }
        : null,
      quiz: this.inQuiz
        ? {
            index: this.quizIndex,
            total: this.quiz.length,
            points: MUSTACHE_POINTS,
            timeLimit: MUSTACHE_TIME,
            remainingMs: this.remainingMs(),
            options: this.quizItem?.options ?? [],
            choice: p.choice,
            done: this.phase === 'quiz' && this.isDone(p),
            correct: this.phase === 'quizReveal' ? this.quizItem.correct : null,
            name: this.phase === 'quizReveal' ? this.quizItem.name : null,
            photo: this.phase === 'quizReveal' ? this.quizItem.photo : null,
          }
        : null,
    };
  }
}
