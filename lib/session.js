import crypto from 'node:crypto';
import { findMatch, toKey } from './match.js';

export const MAX_STRIKES = 3;

const newRound = () => ({ found: new Set(), misses: new Set(), strikes: 0, points: 0 });

// One live game: lobby -> (question -> reveal -> leaderboard)* -> final.
export class Session {
  constructor({ pin, game, joinUrl, qr, onChange }) {
    Object.assign(this, { pin, game, joinUrl, qr, onChange });
    this.hostKey = crypto.randomUUID();
    this.phase = 'lobby';
    this.qIndex = -1;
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
    const player = { id: crypto.randomUUID(), name, score: 0, prevRank: null, online: 0, round: newRound() };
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

  next() {
    if (this.phase === 'final') return;
    if (this.phase === 'question') return this.endRound();
    if (this.phase === 'reveal' && !this.isLastQuestion) return this.setPhase('leaderboard');
    if (this.phase === 'lobby' && !this.players.size) throw new Error('Vent til minst én spiller har blitt med');
    if (this.isLastQuestion) return this.setPhase('final');
    this.startQuestion(this.qIndex + 1);
  }

  setPhase(phase) {
    this.phase = phase;
    this.changed();
  }

  startQuestion(i) {
    this.qIndex = i;
    this.ranked().forEach((p, rank) => {
      p.prevRank = rank + 1;
      p.round = newRound();
    });
    const ms = this.question.timeLimit * 1000;
    this.endsAt = Date.now() + ms;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.endRound(), ms);
    this.setPhase('question');
  }

  endRound() {
    if (this.phase !== 'question') return;
    clearTimeout(this.timer);
    this.setPhase('reveal');
  }

  isDone(p) {
    return p.round.strikes >= MAX_STRIKES || p.round.found.size === this.question.answers.length;
  }

  // Ends the round early once every connected player is out of guesses.
  maybeEndRound() {
    if (this.phase !== 'question') return false;
    const active = [...this.players.values()].filter((p) => p.online > 0);
    if (!active.length || !active.every((p) => this.isDone(p))) return false;
    this.endRound();
    return true;
  }

  guess(playerId, text) {
    const p = this.players.get(playerId);
    if (!p || this.phase !== 'question') return { result: 'closed' };
    if (this.isDone(p)) return { result: 'locked' };
    const key = toKey(text);
    if (!key) return { result: 'empty' };

    const answers = this.question.answers;
    const i = findMatch(text, answers);
    let res;
    if (i === -1 && p.round.misses.has(key)) {
      res = { result: 'repeat' };
    } else if (i === -1) {
      p.round.misses.add(key);
      p.round.strikes++;
      res = { result: 'wrong', strikes: p.round.strikes, maxStrikes: MAX_STRIKES };
    } else if (p.round.found.has(i)) {
      res = { result: 'duplicate', answer: answers[i].text };
    } else {
      p.round.found.add(i);
      p.round.points += answers[i].points;
      p.score += answers[i].points;
      res = { result: 'correct', answer: answers[i].text, points: answers[i].points };
    }
    if (!this.maybeEndRound()) this.changed();
    return res;
  }

  ranked() {
    return [...this.players.values()].sort((a, b) => b.score - a.score);
  }

  remainingMs() {
    return this.phase === 'question' ? Math.max(0, this.endsAt - Date.now()) : 0;
  }

  get inRound() {
    return this.phase === 'question' || this.phase === 'reveal';
  }

  hostView() {
    const q = this.question;
    const players = [...this.players.values()];
    const revealed = this.phase === 'reveal';
    return {
      pin: this.pin,
      title: this.game.title,
      phase: this.phase,
      qIndex: this.qIndex,
      total: this.game.questions.length,
      isLast: this.isLastQuestion,
      joinUrl: this.joinUrl,
      qr: this.phase === 'lobby' ? this.qr : null,
      players: players.map((p) => ({ id: p.id, name: p.name, online: p.online > 0 })),
      question: this.inRound
        ? {
            text: q.text,
            timeLimit: q.timeLimit,
            remainingMs: this.remainingMs(),
            doneCount: players.filter((p) => this.isDone(p)).length,
            answers: q.answers.map((a, i) => ({
              text: revealed ? a.text : null,
              points: revealed ? a.points : null,
              foundBy: players.filter((p) => p.round.found.has(i)).length,
            })),
          }
        : null,
      leaderboard: this.ranked().map((p, i) => ({
        id: p.id,
        name: p.name,
        score: p.score,
        roundPoints: p.round.points,
        rank: i + 1,
        prevRank: p.prevRank,
      })),
    };
  }

  playerView(p, ranked = this.ranked()) {
    const q = this.question;
    return {
      phase: this.phase,
      title: this.game.title,
      name: p.name,
      score: p.score,
      rank: ranked.indexOf(p) + 1,
      playerCount: ranked.length,
      qIndex: this.qIndex,
      total: this.game.questions.length,
      roundPoints: p.round.points,
      round: this.inRound
        ? {
            text: q.text,
            timeLimit: q.timeLimit,
            remainingMs: this.remainingMs(),
            strikes: p.round.strikes,
            maxStrikes: MAX_STRIKES,
            done: this.isDone(p),
            answers: q.answers.map((a, i) => {
              const found = p.round.found.has(i);
              const show = found || this.phase === 'reveal';
              return { found, text: show ? a.text : null, points: show ? a.points : null };
            }),
          }
        : null,
    };
  }
}
