# Feud!

Family Feud, Kahoot style. The host shows the board on a big screen; players join on their phones with a PIN and type guesses to find the most popular answers.

## Run

```sh
npm install
npm start        # or: npm run dev (restarts on changes)
```

Open http://localhost:3000 on the big screen. Players join on their phones via the URL/QR code shown in the lobby, which points to `PUBLIC_URL`. There are two ways to reach the game:

- **Same network (default):** phones on the same Wi‑Fi as your machine. The server detects your local address by itself; if it picks the wrong one, set it yourself:

  ```sh
  PUBLIC_URL=http://192.168.1.50:3000 npm start
  ```

- **Through a tunnel:** phones on any network – guest Wi‑Fi, mobile data or somewhere else entirely. See [Through a tunnel](#through-a-tunnel-players-on-other-networks) below.

### Through a tunnel (players on other networks)

If phones can't reach your machine directly (guest Wi‑Fi that isolates devices, players on mobile data, or a remote game), expose the server through a tunnel and point `PUBLIC_URL` at it, so the lobby shows the tunnel address and QR code.

1. Start a tunnel to port 3000 – for example with [Cloudflare's quick tunnels](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/) (no account needed; `brew install cloudflared`):

   ```sh
   cloudflared tunnel --url http://localhost:3000
   ```

   It prints an address like `https://random-words.trycloudflare.com`. Keep it running.

2. In another terminal, start the game with that address:

   ```sh
   PUBLIC_URL=https://random-words.trycloudflare.com npm start
   ```

3. Run the big screen from http://localhost:3000 as usual. Players scan the QR code or open `https://random-words.trycloudflare.com/play`.

ngrok works the same way: `ngrok http 3000`, then use its `https://…ngrok-free.app` address as `PUBLIC_URL`.

Good to know:

- A quick tunnel gets a **new address every time** it starts, so start the tunnel first, then (re)start the server with the new `PUBLIC_URL`. Changing `PUBLIC_URL` needs a server restart, which ends any game in progress.
- **Anyone with the address can reach the whole app, including `/admin`, where games can be edited and deleted** – there's no login. Share the address only with players, and stop the tunnel (Ctrl+C) when the party's over.
- The live game uses WebSockets (Socket.IO), which both Cloudflare and ngrok tunnels pass through. Expect a little extra delay compared to the local network.

## Pages

- `/effekter` – preview the reveal animation and sound each answer gets on the big screen, all sounds, and the finale fireworks
- `/admin` – create and edit games (questions, up to 8 answers with points, plus alternative spellings to accept)
- `/host` – pick a game and run it on the big screen (Space / → advances)
- `/play` – players join here

## Rules

- Each question starts with a normal round: every player gets exactly **one** answer (within the time limit). Wrong answers, and answers already on the board, still use up your answer.
- Nobody learns whether they were right until the round ends – the board, scores and the phone stay quiet until then. Several players can take the same answer in the same round.
- When the round ends, the answers that were taken are revealed and points handed out. If any answers are left, a bonus round ("Bonusrunde", ×2 points) follows with the remaining answers, and if answers are still left, a final "Bonus-bonusrunde" (×4).
- The question ends when the board is cleared or after the last bonus round. Then the rest of the board is revealed and the leaderboard shown.
- Guesses are matched forgivingly: case, punctuation, filler words (en/ei/et…), common Norwegian endings (hunden/hunder → hund) and small typos are ignored. Add synonyms under "Godta også".

## Bonus round: "Hvem sin bart?"

After the last question comes a Kahoot-style round with one picture per file in `mustaches/`. Players pick who the mustache belongs to from four names on their phones (20 seconds each); each right answer gives 50 points. The order, the full name shown for each picture and its three wrong names are set in `data/mustaches.json` (`picture` is the file name before "bart"/"vanlig"). The right answer's place among the four buttons is shuffled every game. Pictures not listed there come last, named after the file (`Magnus Ouren bart.png` → Magnus Ouren) with made-up Norwegian names as wrong options. If there's a `<Name> vanlig.jpg` next to the mustache, that photo is shown when the answer is revealed. Add or remove pictures in the folder to change the round; with no pictures it's skipped. The host can also skip it from its intro screen.

## Sound

The big screen plays Christmas-themed sound effects (synthesized in the browser, no audio files): sleigh bells, Jingle Bells, a ding for each revealed answer plus a themed sound per answer, ticks for the last five seconds, drumrolls, fanfares and fireworks. Browsers only allow sound after a click, so the first click on the host page turns it on (the 🔈 button pulses until then). Toggle sound with the button in the control bar or the M key. Phones are silent.

Quiet Christmas background music plays on the big screen: four public-domain recordings by U.S. Air Force bands in `public/music/` (sources in `public/music/CREDITS.md`). Every new game starts the music with Jingle Bells; after that, random tracks play on repeat (never the same one twice in a row). It dips while effects play so they're easy to hear, and the 🎵 button turns it off. Tune the levels at the top of `public/sound.js`: `MUSIC_VOLUME`, `EFFECTS_VOLUME` and `MUSIC_DUCKING`.

## Import from a survey (CSV)

```sh
npm run import data/julekveld.csv "Julekveld topp 10"
```

Columns: `Spørsmål, Svar, Antall, Godta også` (the last is optional and comma separated). Only the 8 most popular answers per question are kept, and points are each answer's share of the votes for those 8, in percent. Answers like `Hjemme alene / Home Alone` or `Vegetar (nøttestek …)` also accept each `/` part and the text without the parentheses. Re-running replaces the game (its id is the file name), so edits made in `/admin` are overwritten.

Games are stored in `data/games.json`. Live games are held in memory, so restarting the server ends them.
