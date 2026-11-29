# Meadow & Kettle

Open **Play-Meadow-and-Kettle.html** in a desktop browser to play offline. To run the editable version from this folder, use `python3 -m http.server 8000 --directory dist` and open http://localhost:8000. The game runs entirely in the browser.

## Replacing the traveler

1. Replace the three transparent WebP files in `dist/art/`. Keep their filenames.
2. Each row faces one direction. From the top, the rows are **N, NE, E, SE, S, SW, W, NW**. Put successive poses left to right. You can mirror NE, E and SE for the matching left-facing rows.
3. Use 256 × 256 cells, including transparent padding. Align the point on the ground between the feet at **(128, 208)** in every cell. Keep body proportions, scale and hip placement consistent across sheets. During the last step into combat the renderer can combine the upper body of the first two attack poses with walking legs.
4. Refresh the editable game to see your changes. Run `python3 tools/build_offline.py` from the extracted folder to rebuild the standalone HTML.

| File | Sheet size | Frames per direction | Frame order |
| --- | --- | --- | --- |
| player-idle.webp | 768 × 2048 | 3 | Relaxed, halfway through breath, full breath. The loop returns through the middle pose. |
| player-walk.webp | 2048 × 2048 | 8 | Start at first boot contact. Place the opposite contact at frame 5 and draw the passing poses between. |
| player-attack.webp | 1024 × 2048 | 4 | Windup, backswing, contact, follow-through. The third frame coincides with the damage event. |

The walk advances with distance traveled. The art uses 1.36 world units per complete two-step cycle. If custom steps are a different length, adjust `stride` in `dist/player-animation.js`. The foot pivot and world scale are in the same file.

## Ground tiles

`dist/art/tiles/` holds five repeating 512 × 512 ground tiles: `grass-a.webp`, `grass-b.webp`, `dirt.webp`, `flowered.webp` and `mud.webp`. Gemini generated them from Claude's prompt, using the concept image as the style reference. They were made seamless with a toroidal edge crossfade. `dist/ground-tiles.js` uses `land.webp` as a colour map: its painted paths, river and grass decide which tile appears where, and the river water still comes from the painting. One tile repeat covers 5 world units. To swap a tile, replace the file, keep its name and keep it seamless.

## Changed game files

- `dist/player-animation.js` selects the directional pose, walk phase, breathing frame and attack timing.
- `dist/game.js` turns the traveler before moving, advances along the existing path and passes actual travel distance and hit times to the renderer.
- `dist/render.js` draws the grounded sprite and oval shadow, sets the follow-camera tilt and handles WebGL and software rendering.
- `dist/map.js` reuses static scenery geometry and skips offscreen drawing.
- `dist/index.html` loads the animation module and `ground-tiles.js`.
- `dist/ground-tiles.js` builds the ground region map, loads the tiles and bakes them for the software renderer.
- `dist/art/player-idle.webp`, `dist/art/player-walk.webp` and `dist/art/player-attack.webp` contain the new traveler poses.
