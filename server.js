import crypto from 'node:crypto';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import QRCode from 'qrcode';
import { Server } from 'socket.io';
import { MUSTACHE_DIR } from './lib/mustache.js';
import { Session } from './lib/session.js';
import * as store from './lib/store.js';

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://${lanAddress()}:${PORT}`).replace(/\/$/, '');
const SESSION_TTL_MS = 3 * 60 * 60 * 1000;
// Changes on every restart, so open pages can tell they're running old code.
const BOOT_ID = crypto.randomUUID();

function lanAddress() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) return a.address;
  }
  return 'localhost';
}

// --- REST API for managing games ---------------------------------------

const app = express();
app.use(express.json({ limit: '1mb' }));
// "/host/" → "/host" (browsers sometimes add the slash; pages are files, not folders).
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path === '/' || !req.path.endsWith('/')) return next();
  const query = req.url.slice(req.path.length);
  // Leading slashes collapsed too, so "//evil.com/" can't redirect off-site.
  res.redirect(301, `/${req.path.replace(/^\/+|\/+$/g, '')}${query}`);
});
app.use(express.static(path.join(import.meta.dirname, 'public'), { extensions: ['html'] }));
app.use('/mustaches', express.static(MUSTACHE_DIR));

app.get('/api/games', async (req, res) => res.json(await store.listGames()));

app.get('/api/games/:id', async (req, res) => {
  const game = await store.getGame(req.params.id);
  if (!game) return res.status(404).json({ error: 'Fant ikke spillet' });
  res.json(game);
});

app.post('/api/games', async (req, res) => {
  res.status(201).json(await store.saveGame({ ...req.body, id: undefined }));
});

app.put('/api/games/:id', async (req, res) => {
  res.json(await store.saveGame({ ...req.body, id: req.params.id }));
});

app.delete('/api/games/:id', async (req, res) => {
  await store.deleteGame(req.params.id);
  res.status(204).end();
});

// --- Live game sessions ------------------------------------------------

const httpServer = createServer(app);
const io = new Server(httpServer);
const sessions = new Map();

function broadcast(s) {
  io.to(`host:${s.pin}`).emit('host:state', s.hostView());
  const ranked = s.ranked();
  for (const p of s.players.values()) io.to(`player:${p.id}`).emit('player:state', s.playerView(p, ranked));
}

function createPin() {
  let pin;
  do pin = String(crypto.randomInt(100000, 1000000));
  while (sessions.has(pin));
  return pin;
}

function endSession(s) {
  s.dispose();
  sessions.delete(s.pin);
  for (const id of s.players.keys()) io.to(`player:${id}`).emit('session:ended');
}

setInterval(() => {
  const cutoff = Date.now() - SESSION_TTL_MS;
  for (const s of sessions.values()) if (s.touchedAt < cutoff) endSession(s);
}, 10 * 60 * 1000).unref();

io.on('connection', (socket) => {
  socket.emit('server:hello', { bootId: BOOT_ID });

  // Every event replies through its ack with either a result or { error }.
  const on = (event, handler) =>
    socket.on(event, async (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        reply((await handler(payload ?? {})) ?? {});
      } catch (err) {
        reply({ error: err.message });
      }
    });

  const hosted = () => {
    const s = sessions.get(socket.data.hostPin);
    if (!s) throw new Error('Fant ikke spillet');
    return s;
  };

  const attachHost = (s) => {
    socket.data.hostPin = s.pin;
    socket.join(`host:${s.pin}`);
    socket.emit('host:state', s.hostView());
  };

  const leavePlayer = () => {
    const ref = socket.data.player;
    if (!ref) return;
    socket.data.player = null;
    socket.leave(`player:${ref.id}`);
    sessions.get(ref.pin)?.setOnline(ref.id, -1);
  };

  on('host:create', async ({ gameId }) => {
    const game = await store.getGame(gameId);
    if (!game) throw new Error('Fant ikke spillet');
    if (!game.questions.length) throw new Error('Spillet har ingen spørsmål ennå');
    const pin = createPin();
    const joinUrl = `${PUBLIC_URL}/play?pin=${pin}`;
    const qr = await QRCode.toDataURL(joinUrl, { margin: 1, width: 320 });
    const s = new Session({ pin, game, joinUrl, qr, onChange: broadcast });
    sessions.set(pin, s);
    attachHost(s);
    return { pin, hostKey: s.hostKey };
  });

  on('host:resume', ({ pin, hostKey }) => {
    const s = sessions.get(pin);
    if (!s || s.hostKey !== hostKey) throw new Error('Fant ikke spillet');
    attachHost(s);
    return { pin, hostKey };
  });

  on('host:next', () => {
    hosted().next();
  });

  on('host:skip', () => {
    hosted().skipQuestion();
  });

  on('host:kick', ({ playerId }) => {
    hosted().removePlayer(playerId);
    io.to(`player:${playerId}`).emit('player:kicked');
    io.in(`player:${playerId}`).socketsLeave(`player:${playerId}`);
  });

  on('host:end', () => {
    endSession(hosted());
  });

  on('player:join', ({ pin, name, playerId }) => {
    const s = sessions.get(String(pin ?? '').trim());
    if (!s) throw new Error('Fant ingen spill med den PIN-koden');
    const p = s.players.get(playerId) ?? s.addPlayer(name);
    leavePlayer();
    socket.data.player = { pin: s.pin, id: p.id };
    socket.join(`player:${p.id}`);
    s.setOnline(p.id, +1);
    return { playerId: p.id };
  });

  on('player:guess', ({ text }) => {
    const ref = socket.data.player;
    const s = ref && sessions.get(ref.pin);
    if (!s) throw new Error('Du er ikke med i et spill');
    return s.guess(ref.id, String(text ?? '').slice(0, 60));
  });

  on('player:choose', ({ index }) => {
    const ref = socket.data.player;
    const s = ref && sessions.get(ref.pin);
    if (!s) throw new Error('Du er ikke med i et spill');
    return s.choose(ref.id, Number(index));
  });

  socket.on('disconnect', leavePlayer);
});

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`Feud! kjører`);
  console.log(`  Vert / rediger spill: http://localhost:${PORT}`);
  console.log(`  Spillere blir med på: ${PUBLIC_URL}/play`);
});
