// Starts a Cloudflare quick tunnel and the game server with PUBLIC_URL set to
// the tunnel's address: `npm run tunnel`. Needs cloudflared
// (`brew install cloudflared`). Ctrl+C stops both.
import { spawn } from 'node:child_process';

const PORT = Number(process.env.PORT) || 3000;
let server;
let stopping = false;

const tunnel = spawn('cloudflared', ['tunnel', '--url', `http://localhost:${PORT}`], {
  stdio: ['ignore', 'ignore', 'pipe'],
});

tunnel.on('error', (err) => {
  console.error(err.code === 'ENOENT' ? 'Fant ikke cloudflared. Installer med: brew install cloudflared' : err.message);
  process.exit(1);
});

// cloudflared logs to stderr; the address shows up a few seconds after start.
let log = '';
tunnel.stderr.on('data', (chunk) => {
  if (server) return;
  log += chunk;
  const url = log.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0];
  if (!url) return;
  server = spawn(process.execPath, ['server.js'], {
    stdio: 'inherit',
    env: { ...process.env, PUBLIC_URL: url },
  });
  server.on('exit', (code) => {
    stopping = true;
    tunnel.kill();
    process.exit(code ?? 0);
  });
});

tunnel.on('exit', (code) => {
  if (stopping) return;
  if (!server) console.error(`cloudflared stoppet (kode ${code}) før den ga en adresse:\n${log}`);
  else console.error('Tunnelen stoppet – spillerne kommer ikke lenger inn.');
  server?.kill();
  process.exit(1);
});

// Never leave the tunnel running on its own, however we exit.
process.on('exit', () => {
  tunnel.kill();
  server?.kill();
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    stopping = true;
    tunnel.kill();
    server?.kill();
  });
}
