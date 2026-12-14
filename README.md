# Feud!

Family Feud, Kahoot style. The host shows the board on a big screen; players join on their phones with a PIN and type guesses to find the most popular answers.

## Run

```sh
npm install
npm start        # or: npm run dev (restarts on changes)
```

Open http://localhost:3000 on the big screen. Phones must be on the same network and join via the URL/QR code shown in the lobby. If the auto-detected address is wrong, set it yourself:

```sh
PUBLIC_URL=http://192.168.1.50:3000 npm start
```

## Pages

- `/admin` – create and edit games (questions, up to 8 answers with points, plus alternative spellings to accept)
- `/host` – pick a game and run it on the big screen (Space / → advances)
- `/play` – players join here

## Rules

- Each question has a time limit. Players type as many guesses as they want.
- Each answer found gives its points. A wrong guess is a strike – three strikes and you're out for that round.
- Guesses are matched forgivingly: case, punctuation, filler words (en/ei/et…), common Norwegian endings (hunden/hunder → hund) and small typos are ignored. Add synonyms under "Godta også".
- The round ends when time runs out, everyone is done, or the host ends it. Then the board is revealed and the leaderboard shown.

Games are stored in `data/games.json`. Live games are held in memory, so restarting the server ends them.
