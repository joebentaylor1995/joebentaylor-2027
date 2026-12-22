# Performance audit against the DOMGL approach — 22 December 2026

The approach: the HTML owns layout, clicks, selection and accessibility. The GPU draws a copy of it in the same boxes, and it should cost nothing while nothing moves.

Measured on the production build in Chrome on an Apple silicon Mac, with its graphics card and without one. Not measured on a phone.

## Changed

| | Before | After |
| --- | --- | --- |
| Home's Lighthouse performance, no graphics card, 4× slower processor | 63 | 100 |
| Home opens in a browser with no WebGL at all, desktop / phone width | 19.4s / 18.0s | 5.1s / 3.6s |
| Downloaded by any page once it is idle (phone width) | 11.3MB | 8.2MB |
| Water keeps simulating after the pointer stops | 12s | 8s |
| Page transitions started by loading Home / opening Profile / opening the booking form | 5 / 2 / 1 | 0 / 0 / 0 |

- **No graphics card.** The browser drew the hero on the processor, which blocked the slowed-down page for about 3s. When WebGL was missing altogether, the loader waited out its 15s limit. The two heroes now ask for WebGL only when it is fast (`failIfMajorPerformanceCaveat`), and say so when they can't have it (`data-liquid-ready='failed'`), so the loader opens onto the HTML straight away. It looks the same at rest, without the water.
- **Preloaded pictures.** The ribbon posters and awards were fetched as JPEG. The same 86 pictures as WebP weigh 4.4MB instead of 7.5MB, and are closer to the originals (median PSNR 42.4 against 41.8dB).
- **Water.** Compared with the settled frame, a stirred one is identical from 7.8s on. The remaining seconds drew the same picture.
- **Lost clicks.** `NavigationWave` started a page transition for every background update, not only page changes. React ignores clicks and typing while one starts: about 20ms here, far longer on a slow machine. Only a page change starts one now.
- **Reduced motion.** `SmoothScroll` dropped its wrapper once it learned of the preference, so React threw the page away and rebuilt it just after it loaded. The preference is now known from the first render, and the wrapper stays.

## Holds up

- Every page keeps 16.7ms frames on a graphics card, idle and scrolling, with no slow frame.
- Every scene in the site's own pages runs from the GSAP ticker, stops offscreen and stops when settled. Case studies and Profile draw nothing at rest. Home draws only because its logo strip moves.
- The WebGPU layer (Profile and case-study panels) keeps the HTML in place for clicks, focus and screen readers, redraws only when something changed, and gives way to the HTML without WebGPU.

## Falls short

1. **Many canvases instead of one.** Profile holds seven GPU contexts, and its WebGPU layer copies those canvases in. Effects can't pass between them, and phones limit how many may exist. Moving scenes into the layer one at a time fixes both.
2. **Nothing adapts to a slow graphics card.** Home draws at up to 2× the screen's pixels with no overall limit, so a 5K display asks for 14.7 million a frame (case studies stop at 4 million). Lowering the resolution only while frames are slow would leave everyone else's picture alone.
3. **The Projects ribbon is a separate page in an iframe.** It has its own frame loop and context, so the layer can't reach it.
4. **8.2MB is still a lot for a phone.** What remains is mostly the ribbon posters, the awards and the keycap's frames, fetched ahead so Projects and Profile open without load-ins. Fetching less would bring those back.
