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

## Props (scene density)

Bushes, grass clumps, flower patches, mushrooms, a log, a stump, rocks and reeds are decorative props. Gemini generated 18 images from Claude's prompts. Each image is a single prop, lit from the upper left, on a flat magenta (#FF00FF) background.

1. **Cutout.** `props-work/cutout.py` sits next to this folder, outside `dist/`. It keys out the magenta against each image's own background colour, removes the magenta spill from the edges and trims each prop to its bounding box. It also reports the near-magenta pixels left after cleanup, which should be zero. The raw images are in `props-raw/` and the cutouts in `props-work/cut/`. Neither folder ships.
2. **Sheet.** `props-work/pack.py` scales each cutout to its world size and packs all 18 into `dist/art/props.webp` (2048 × 1024, 200 px per world unit). It also writes `dist/props-data.js` with each prop's name, kind, rectangle on the sheet, anchor (bottom centre) and world size. For scale, a bush is 1.8 world units tall, about 0.8 of the traveler's 2.28. Grass is 0.8–1.0 tall, flower patches are 1.7 wide, mushrooms 0.42 tall, and the log, stump and rocks 0.6–0.9. To change a size, edit the table in `pack.py` and run it again.
3. **Scatter.** `dist/props.js` places the props once, while the meadow loads. It uses the Stage 2 region map and fixed random numbers, so the layout is the same on every load. Props grow in clusters:
   - reeds only on the river's mud banks
   - flower patches only in flowered grass
   - bushes and mushrooms at tree bases and around the edge of the walkable meadow, with the occasional log or stump
   - rocks beside the dirt path, never on it
   - grass tufts anywhere on grass
   
   A final pass starts a grass tuft wherever open grass in the main meadow is more than about 2 world units from any prop, tree or house. Nothing is placed on the path, on the bridge, in the river or inside houses and fences.
4. **Drawing.** Props are camera-facing cards like the traveler. In WebGL they draw in one batch, depth-tested against the rest of the scenery. Each prop has a ground shadow cast toward the lower right, like the trees and monsters; the shadows are baked into the trees' static batch. A prop standing in front of the traveler fades the same way tree crowns and rocks do. The software renderer draws the props from the same sheet, but there only bushes, rocks, wood and mushrooms cast shadows.

Props never block walking or clicks. They add no colliders and no click targets.

**Debug:** tap **D** to open the debug panel, then press **P** (or click *P · Props*) to switch every prop on or off and compare the frame rate.

## Changed game files

- `dist/player-animation.js` selects the directional pose, walk phase, breathing frame and attack timing.
- `dist/game.js` turns the traveler before moving, advances along the existing path and passes actual travel distance and hit times to the renderer.
- `dist/render.js` draws the grounded sprite and oval shadow, sets the follow-camera tilt and handles WebGL and software rendering.
- `dist/map.js` reuses static scenery geometry and skips offscreen drawing.
- `dist/index.html` loads the animation module and `ground-tiles.js`.
- `dist/ground-tiles.js` builds the ground region map, loads the tiles and bakes them for the software renderer.
- `dist/art/player-idle.webp`, `dist/art/player-walk.webp` and `dist/art/player-attack.webp` contain the new traveler poses.
- `dist/art/props.webp` and `dist/props-data.js` hold the prop sheet and its data. `dist/props.js` scatters the props.
- `dist/render.js` draws the props in one batch and fades them in front of the traveler. `dist/map.js` runs the scatter and adds the prop shadows to the static batch. `dist/game.js` runs the scatter during loading. `dist/landscape.js`, `dist/motion-debug.js` and `dist/index.html` add the **P** toggle.
