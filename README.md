# Meadow & Kettle

A cozy browser game prototype in the style of classic Ragnarok Online: real 3-D ground with sun and shadow, a fixed camera, and flat 2-D sprite characters standing on it. Click to move, click a monster to fight, take tea to rest.

**Play:** open `index.html` (this repo is published with GitHub Pages). The game runs entirely in the browser. Debug: press **D** for the debug panel (FPS counter inside), **F** frame viewer, **S** sun/shadows, **T** tree volume, **H** hills.

## Layout

The playable game files live at the repo root (`index.html`, `*.js`, `*.css`, `art/`). This is the same file set as the game's `dist/` folder — when handing the game to another tool as a zip, these files go inside a `dist/` folder.

- `player-animation.js` — directional pose selection, walk phase, breathing, attack timing
- `game.js` — movement, combat, tea, save state
- `render.js` — renderer (WebGL with Canvas2D fallback), shadows, canopy/rock fades
- `map.js`, `ground.js`, `landscape.js`, `trees.js` — world, hills/river, sun, trees
- `motion-debug.js` — debug panel and toggles
- `art/*.webp` — sprite sheets: 256×256 cells, rows N, NE, E, SE, S, SW, W, NW from the top, foot pivot at (128, 208)

## Replacing the traveler

Swap the three WebP sheets in `art/` keeping filenames and the format above. The walk advances with distance traveled (1.36 world units per two-step cycle; adjust `stride` in `player-animation.js` for different step lengths).

## History

Built with ChatGPT Work (through v5), then continued locally with Claude Code: canopy fade, monster shadows, FPS counter, performance trims, and an animation pass (canopy sway, river glints, monster idle bounce, walk crossfade, combat pop).
