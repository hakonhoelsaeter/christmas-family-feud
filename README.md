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
- Phones connect over WebSocket only (no HTTP-polling fallback), so a network that blocks WebSockets can't join. A Cloudflare quick tunnel handled 100 players fine in a load test, but connections start failing around 200 (its limit is 200 concurrent requests).

## Pages

- `/effekter` – preview the reveal animation and sound each answer gets on the big screen, all sounds, and the finale fireworks
- `/admin` – create and edit games (questions, up to 8 answers with points, plus alternative spellings to accept)
- `/host` – pick a game and run it on the big screen (Space / → advances)
- `/play` – players join here

## How to play

Feud! is played in teams (or alone) on phones, with a big screen that everyone watches. The goal is to guess the **most popular answers** from a survey – not the right answer, but what most people said. More popular answers are worth more points.

### A game, step by step

1. **Join.** The host opens a game on the big screen. Each team scans the QR code (or goes to the address shown and types the PIN) and picks a team name. Names pop up on the big screen as teams join.
2. **Questions.** The host starts the game, and the first survey question appears, for example *"Hva spiser du på julaften?"*, above a board of hidden answers (up to 8). The most popular answer is tile 1.
3. **Answer.** Each team types **one** answer on its phone before the time runs out. That's it – one try per round, so choose carefully.
4. **Reveal.** When everyone has answered (or the time is up), the board flips the answers that were found, each with its own little animation, and the big screen shows what every team answered, coloured green (right), red (wrong), orange (already taken) or grey (no answer).
5. **Bonus rounds.** If answers are still hidden, the same question continues with a **Bonusrunde** for the remaining answers – worth **double points**. If answers are *still* left after that, a **Bonus-bonusrunde** follows at **four times the points**. Then the rest of the board is revealed.
6. **Scoreboard.** After each question the scoreboard shows everyone's points for that question, then reorders to show the new standings.
7. **Hvem sin bart?** After the last question comes a bonus round: close-ups of mustaches belonging to people you know. Pick who it belongs to.
8. **The winner** is revealed on the big screen with a drumroll, fireworks and a lot of noise.

### Points

- A right answer gives the points shown on its tile: the share of survey respondents who gave that answer, in percent. If 46% said *Ribbe*, Ribbe is worth 46 points.
- In a **Bonusrunde** the points are doubled (×2), in a **Bonus-bonusrunde** quadrupled (×4). *Ribbe* found in the Bonus-bonusrunde is worth 184 points – so the less popular answers left on the board can still be worth a lot.
- Several teams can find the same answer in the same round, and they all get the points.
- Answers already on the board from an earlier round give **no points** – find one of the hidden ones. Wrong answers give nothing, but there's no penalty either.
- Nobody finds out whether they were right until the round is over: the phone only shows what you answered, and the scores don't move until the reveal.
- **Hvem sin bart?** gives 50 points for each right name.

### Typing answers

You don't have to spell perfectly. Answers are matched forgivingly: upper/lower case, punctuation, small typos, filler words (*en, ei, et, min* …) and common Norwegian endings (*hunden, hunder → hund*) are ignored, and many answers accept other wordings too – *"pinnekjøt"*, *"polar express"* or *"brun"* all count. Each answer has a list of accepted alternatives ("Godta også" in `/admin`).

### Hvem sin bart?

Each picture shows just a mustache. On their phones, teams choose between four to six names (coloured buttons, Kahoot style) within 20 seconds. When the time is up the real owner is revealed with a full photo, together with who guessed what. The pictures are in `mustaches/` (`<Name> bart.png` for the question, `<Name> vanlig.jpg` for the reveal photo). The order, the full name shown for each picture and its wrong names (up to five) are set in `data/mustaches.json`, where `picture` is the file name before "bart"/"vanlig". The right answer's place among the buttons is shuffled every game. Pictures that aren't listed there come last, named after the file, with made-up Norwegian names as wrong options. With no pictures, the round is skipped.

### For the host

The host runs everything from the big screen with the button in the bottom right corner (or the keyboard):

| Key | Does |
|---|---|
| Space, → or Enter | Next step: start, end the round early, next bonus round, scoreboard, next question … |
| S | Skip: drop the remaining bonus rounds and reveal the board, or skip the mustache round from its intro |
| M | Sound on/off (the 🎵 button turns just the music on/off) |

Click a team name in the lobby to remove it. Teams that join in the middle of a round can answer from the next round on. If a phone loses its connection it rejoins the same team when it reconnects.

## Sound

The big screen plays Christmas-themed sound effects (synthesized in the browser, no audio files): sleigh bells, Jingle Bells, a ding for each revealed answer plus a themed sound per answer, ticks for the last five seconds, drumrolls, fanfares and fireworks. Browsers only allow sound after a click, so the first click on the host page turns it on (the 🔈 button pulses until then). Toggle sound with the button in the control bar or the M key. Phones are silent.

Quiet Christmas background music plays on the big screen: four public-domain recordings by U.S. Air Force bands in `public/music/` (sources in `public/music/CREDITS.md`). Every new game starts the music with Jingle Bells; after that, random tracks play on repeat (never the same one twice in a row). It dips while effects play so they're easy to hear, and the 🎵 button turns it off. Tune the levels at the top of `public/sound.js`: `MUSIC_VOLUME`, `EFFECTS_VOLUME` and `MUSIC_DUCKING`.

## Import from a survey (CSV)

```sh
npm run import data/julekveld.csv "Julekveld topp 10"
```

Columns: `Spørsmål, Svar, Antall, Godta også` (the last is optional and comma separated). Only the 8 most popular answers per question are kept, and points are each answer's share of the votes for those 8, in percent. Answers like `Hjemme alene / Home Alone` or `Vegetar (nøttestek …)` also accept each `/` part and the text without the parentheses. Re-running replaces the game (its id is the file name), so edits made in `/admin` are overwritten.

Games are stored in `data/games.json`. Live games are held in memory, so restarting the server ends them.
