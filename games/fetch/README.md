# Fetch

The driving game behind the 404 page. `src/components/FetchGame` puts **Play** on the page and opens the game over the
whole screen, in a frame of its own. Nothing here is downloaded until someone presses it.

## Where things are

| Path | What it is |
| --- | --- |
| `index.html`, `style.css`, `src/boot.js` | The way in: the 404, the loading screen and the menu. Inlined into one page |
| `src/main.js` | The game. Everything else in `src/` is imported from here |
| `src/files.js` | Every download: pictures, and models packed for size (`src/meshopt.js` unpacks them) |
| `public/fetch/assets/` | The packed models, pictures (`phone/` holds half-size copies) and sound. Committed |
| `public/fetch/` (the rest) | Built. Ignored by git |

`bun run fetch` builds it, and runs by itself before `dev` and `build`. After changing something in `src/`, run it again
and reload. `bun scripts/build-fetch.ts --hooks` keeps the handles that tests drive the game with (`window.G`, `goTo()`,
`sim()`…): never ship that build.

## Good to know

- **Songs** are licensed, so they live in Sanity (the `SONGS` list in `scripts/build-fetch.ts`) and are streamed from the
  media Worker one at a time. No document points at them, so don't delete them when clearing unused files in the Studio.
- **three.js** is the site's own copy, built from its source files so that only what the game uses is shipped. Drive a
  full run after upgrading it.
- **Sound on phones** has to be started by a tap on the page itself, so `FetchGame` makes the audio and lends it to the
  game through `window.fetchHost`. Opened directly at `/fetch/index.html`, the game makes its own.
- **Scores** are kept in the player's own browser. There is no shared leaderboard.
