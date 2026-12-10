# Highway Dhaba — project rules for Claude

A first-person Indian roadside dhaba job simulator that runs in the browser.
The full design lives in the "Dhaba Simulator — Game Design & Architecture Document" (Claude Doc).

## Stack
- TypeScript, Vite, React 19, React Three Fiber, drei, Rapier physics, Zustand.
- Tests: Vitest (`npm test`). Visual check: `npm run build && npm run screenshot`
  (set `CHROME_PATH=/usr/bin/google-chrome` in Claude cloud sessions; screenshots land in `screenshots/`, git-ignored).
- End-to-end: `npm run e2e` serves a trucker a full meal (chai, roti, dal); `npm run e2e:scenes` plays the cinematic scenes, trucks parking and departing. Both run in CI.
- Models: `npm run models` rebuilds every prop from `blender/scripts/props.py` (needs `pip install bpy`).
- Textures: run the "Fetch Poly Haven assets" workflow (slot=keyword), `git pull`, then `npm run textures`.
- Deploy: GitHub Actions → Cloudflare Pages on every push to `main`.

## Layout
- `src/game/` — pure TypeScript simulation (no React, no three.js). Everything here must be unit-testable.
- `src/scene/` — R3F components (world, dhaba, highway, player). Read state from the store; never hold game rules here.
- `src/ui/` — HUD, phone, menus (React DOM over the canvas).
- `src/audio/` — procedural Web Audio sounds (no audio files); `cues.ts` maps gameplay signals to sounds.
- `content/` — JSON data: dishes, customers, missions, dialogue, locales.
- `blender/scripts/` — Python (bpy) scripts that build models; outputs go to `public/models/` as optimised `.glb`.
- `tools/` — build and asset scripts.

## Game flow
- `src/game/signals.ts` derives named signals from state changes; missions (`content/chapter1.json`) and sounds both listen to them.
- Dishes: 6 thalis and 8 glasses (`content/ingredients.json`). Customers leave them dirty on the charpai, which blocks that seat until cleared; scrub them at the tub. Ingredient costs are in the same file and show as spending in the day report.
- Saves: localStorage, at the start of each day and after every mission (`src/game/save.ts`).
- Every customer arrives in a truck: drives in (12 s), parks in one of 6 bays, the driver walks to a charpai; after they leave the truck reverses out. Routes in `src/scene/layout.ts`.
- Cinematic scenes are data (`content/scenes.json`): camera shots with captions and customers spawned on cue. `"player"` as a shot target hands the camera back. A mission's `scene` field plays one when it completes.
- Model export: `gltf-transform optimize` must keep `--palette false --prune-attributes false --join false --flatten false` or recolourable materials and painted-art UVs are lost; materials that must stay separate need distinct properties. The trucker is a jointed rig (hips, thigh/shin, torso, upper_arm/forearm, head) animated in code; `--flatten false` keeps its hierarchy.

## Rules
1. Simulation runs in the store/systems, rendering only displays it. Game logic changes need a Vitest test.
2. New content (dishes, customers, missions) is data in `content/`, not hard-coded.
3. Performance budget (M1 MacBook Air, 60 fps): ≤150 draw calls, ≤500k triangles, DPR ≤1.5, every asset file < 25 MiB
   (Cloudflare Pages limit), initial download ≤30 MB. Instance repeated objects; bake lighting where possible.
4. Assets: CC0 only (Poly Haven, Kenney, Quaternius) or made here. Record every external asset in `CREDITS.md`.
   No real brand names, logos or licensed music.
5. Textures at 1K–2K, compressed to KTX2; models compressed with gltf-transform. Never commit raw 4K/8K downloads.
6. Keep characters stylised, not photoreal. Tone: warm and funny, never caricature; no religious or caste jokes.
7. Before pushing: `npm test` and `npm run build` must pass. Check visual changes with `npm run screenshot`.
8. Small commits with clear messages; push to `main` after each working step.

## URL helpers (dev/testing)
- `?hour=18.5` starts the clock at 6:30 PM.
- `?shot` skips the start screen and saves, and exposes `window.__game` (store) and `window.__sound` (for screenshots and e2e).
- `?spawn=kitchen|tandoor|seating|sink` picks the starting viewpoint.
