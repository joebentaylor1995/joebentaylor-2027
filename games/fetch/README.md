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
- **High scores** are global: the valley, Horde, and a new board for each daily run. `src/scores.js` talks to
  `/api/fetch-scores`, and the site keeps the scores in Netlify Blobs (`src/data/highScores` in the site's own code).
  - Nothing needs setting up. Deploy previews have boards of their own, so testing there never touches the real ones.
  - Run locally there is no storage, so the boards say they are out of reach and the game plays on.
  - Each run starts by asking for a signed ticket, so a score can't be posted faster than it could be driven. The game
    runs in the player's browser, so a determined cheat can still get through.
  - To remove a score, find its file with `netlify blobs:list fetch-scores` (the name is at the end) and delete it with
    `netlify blobs:delete fetch-scores "<key>"`.
