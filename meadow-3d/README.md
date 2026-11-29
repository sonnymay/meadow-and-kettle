# Meadow & Kettle - Route B 3D test build

A self-contained Three.js experiment: a real 3D chibi character in a toon-shaded meadow, following the Route B concept (`../concept-route-b-gemini.jpg`). It is separate from the 2D game at the repo root and changes none of its files.

**Play:** https://sonnymay.github.io/meadow-and-kettle/meadow-3d/ (after publishing). Click or tap the ground to walk; hold and drag to keep steering.

**Run locally:** ES modules and the GLB load won't work from `file://`. Serve the repo root over HTTP:

```
cd meadow-and-kettle && python3 -m http.server 8000
# open http://localhost:8000/meadow-3d/
```

## Files

- `index.html`: page, importmap, minimal UI
- `style.css`: full-screen canvas and the small title/hint
- `main.js`: the whole slice (scene, toon + outline helpers, procedural textures, trees, blob, character, input, camera)
- `assets/character-raider.glb`: the character model
- `assets/Textures/colormap.png`: the GLB's external palette texture (the GLB points to `Textures/colormap.png`)
- `assets/KENNEY-LICENSE.txt`: the license file from the pack

## Dependencies

- three.js **0.160.0** from unpkg via importmap (`three`, `three/addons/loaders/GLTFLoader.js`, `three/addons/utils/BufferGeometryUtils.js`). Nothing else is loaded from the network.

## Character asset: source and license

- Model: `character-raider.glb` from **Kenney "Mini Characters" (v2.0)** by Kenney (www.kenney.nl)
- Source page: https://kenney.nl/assets/mini-characters (downloaded Nov 29, 2026 via the page's "Continue without donating" download)
- License: **CC0 1.0 (public domain)**, http://creativecommons.org/publicdomain/zero/1.0/. Credit is optional; credited here anyway.
- Clips used: `idle`, `walk` (the file also has sprint, jump, attack-melee, pick-up, emote, die and more)
- The model faces +Z and is about 0.72 units tall. The game rescales it to 1.6 world units.

## How the look is done

- **Toon shading:** every material is `MeshToonMaterial` with a 3-step `DataTexture` gradient map (nearest filtering). The character's GLB materials are converted on load and keep their color and `map`.
- **Outlines:** inverted hull. Each outlined mesh gets a twin mesh with a dark-brown `MeshBasicMaterial` on `BackSide`. Instead of a uniform scale, its vertices are pushed out along *smoothed* normals (an `outlineNormal` attribute averaged across shared positions, so boxy or faceted meshes don't crack at corners). The push is injected right after `<begin_vertex>`, before `<skinning_vertex>`. That means the character's hull is a `SkinnedMesh` bound to the **same skeleton and bind matrix** and animates with the body. Add `?outline=0` to the URL to turn the character outline off if it ever misbehaves.
- **Ground:** a 200×200 plane with a seamless procedural canvas grass texture, one tile every 4 units. A dirt path ribbon with soft alpha edges runs along a curve.
- **Light:** a warm directional sun with PCF soft shadows. The shadow frustum follows the player so the map stays sharp. There is also a hemisphere sky/grass fill, plus light fog. No tone mapping, so the picked colors render as chosen.

## Not in this test

No river or bridge, no combat, no HUD, no saving. Trees have no real collision: a click inside a trunk gets nudged out, but the walk path itself can pass through trunks.

Console handle: `window.m3d` (scene, camera, player, actions, target, moving).
