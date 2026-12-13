# Highway Dhaba — project rules for Claude

A first-person Indian roadside dhaba job simulator that runs in the browser.
The full design lives in the "Dhaba Simulator — Game Design & Architecture Document" (Claude Doc).

## Stack
- TypeScript, Vite, React 19, React Three Fiber, drei, Rapier physics, Zustand.
- Tests: Vitest (`npm test`). Visual check: `npm run build && npm run screenshot`
  (set `CHROME_PATH=/usr/bin/google-chrome` in Claude cloud sessions; screenshots land in `screenshots/`, git-ignored).
- End-to-end: `npm run e2e` serves a trucker a full meal (chai, roti, dal); `npm run e2e:scenes` plays the cinematic scenes, trucks parking and departing; `npm run e2e:chapter2` orders supplies, serves a family parathas and lassi, hires Chotu and plays Tasty Tanu's arrival; `npm run e2e:chapter3` plays the monsoon chapter end to end (rain, storm, roof repair, generator, fridge, curry and omelette, the flood night, brick walls). All run in CI. `node tools/review-monsoon.mjs` takes monsoon review shots into /tmp.
- Models: `npm run models` rebuilds every prop from `blender/scripts/props.py` (needs `pip install bpy`).
- Textures: procedural Blender node recipes in `blender/scripts/texbake.py`, baked in Cycles to tileable colour/roughness/normal sets (cached in `blender/.cache/`; delete a kind's files to re-bake). Surfaces get box-projected UVs in metres (`world_uv`) and vertex-colour grime (`paint_vertex`).
- Performance: `<Model batch>` marks static pieces; `StaticBatcher` (`src/scene/batch.ts`) merges them at runtime into one mesh per material look (plain untextured materials bake their colour into vertex colours and share a material per roughness/metal/side; baked recipes merge by name; `LIVE_MATERIALS` keep identity). `batch="noshadow"` for far scenery, `batch="dishes"` for stacks whose count changes (a separate, cheap group). Originals stay hidden but raycastable. Loose items cast no shadows; traffic casts none; vehicles have `_lod` pieces (consolidated materials). Measure with `node tools/perf-audit.mjs` (draw calls/triangles per viewpoint, busy service) and `node tools/profile-draws.mjs` (per-draw breakdown). Last audit: ≤107 draw calls, ≤480k triangles, 24 MB download.
- Multi-piece models: `dhaba.glb` (building, roof sections, walls, shed, tree, lamp, signboard), `kitchen.glb` (counters, stations, food states, held and carried props), `terrain.glb` (plot, lot, bay lines, fields, road), `fp.glb` (first-person hands), `scenery.glb` (scatter, roadside trees, poles and wires, village, tree line, milestone, yard). Detailed single props: `utensils.py` (tandoor, patila, chai glass, thali, stove, LPG cylinder, milk can, charpai with alpha rope weave, paraat, handi, chulha, tawa, chakla, matka) and `vehicles.py` (truck, car, motorbike) replace the older builders of the same names in `props.py`. `<Model name node look>` picks a piece and tints a copy; `useModelMaterial` drives glow. Review exports with `python3 blender/scripts/render_glb.py` and held items with `node tools/review-held.mjs`.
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
- Saves: localStorage (version 3: cash, missions, pantry, rating, Chotu, settings, estate), at the start of each day and after every mission (`src/game/save.ts`).
- Chapters: `content/chapter1.json`, `content/chapter2.json`, `content/chapter3.json`. Each lists what it `unlocks` (dishes, customer kinds, staff). A finished chapter queues the next, which opens with Bauji's call the next morning.
- Pantry (`src/game/pantry.ts`, `content/supplies.json`): milk, atta, dal, aloo, dahi and gas are stock. Ordered on the phone (P): next morning at 6 AM, or express in 2 hours at 1.5×. Raju brings milk at 7 AM. Milk and dahi lose half overnight.
- Reputation (`src/game/reputation.ts`, `content/reviews.json`): every departing customer leaves a 1–5 star review; the rating moves 6% toward it (30% for a VIP) and scales arrivals. Hygiene drops while dirty dishes sit out (flies after 25 s).
- Customers (`content/customers.json`): trucker (truck), family of 3 (car, needs 2.5★), students (bike), vip (scene only). Orders only use dishes on the menu.
- Paratha (`src/game/paratha.ts`): dough → aloo → belan (rhythm) → tawa → flip → ghee → thali → makkhan. Lassi (`src/game/lassi.ts`): matka ← dahi, sugar → churn (rhythm) → glass → malai. Rhythm minigames share `kitchen.clap` with a `kind`.
- Chotu (`src/game/staff.ts`, `content/staff.json`): clears dirty charpais and scrubs dishes once hired; ₹1,000 advance, ₹150 a day.
- Every customer arrives in a vehicle (truck, car or motorbike): drives in (12 s), parks in one of 8 bays, the party walks to a charpai; after they leave the vehicle reverses out. Routes in `src/scene/layout.ts`; plain world numbers in `src/game/geometry.ts`.
- When every charpai is taken (or has dirty dishes), up to 3 parties stand in front and wait (patience drains at 60%); the first in line takes the next free charpai.
- Highway traffic (`src/game/traffic.ts`) is simulated with the Intelligent Driver Model and brakes for customer vehicles turning in or pulling out. Leaving vehicles wait at the lot exit (indicator blinking) for a gap in the near lane (`blockedBays`, at most 20 s, a toot after a long wait). A flooded highway stops traffic both ways at ±34 m.
- Monsoon (chapter 3, `src/game/weather.ts`, `content/weather.json`): each day has a plan (rain spells with wind and thunder, power cuts, a flood curve, an optional story scene); story days are scripted (day 2 roof storm, floods on days 4, 8 and 11, the last a night flood with a power cut that plays `flood_night`), later days are generated from the seed. Rain keeps bikes and families away and brings truckers in; a closed highway (flood ≥ 0.75) means only stranded drivers on foot (`walkIn`); outer bays flood first (`bayFloodAt`); a dark dhaba at night (no power) gets 40% of arrivals.
- Estate (`src/game/estate.ts`, `content/estate.json`): the seating roof in 4 sections (the storm tears off 1–3 unless walls are brick; broken + rain = wet charpai, customers soaked 3× faster), repaired by hammer rhythm (`roofN` targets, 2 poles then 1 tin sheet per 3-stroke round, 3 sheets a section) and finished by the neighbours scene; generator (₹6,000, 1.2 L/h, 20 L tank, pull-start that can cough, refuel from diesel cans); fridge (₹8,000: dairy loses 10% overnight, chicken keeps unless 3 h unpowered; needed to order eggs and chicken); brick walls (₹12,000: no more roof storms, hygiene decays 30% slower); floods survived (peak ≥ 0.45 and ≥ 3 served during it). Upgrades on the phone; the forecast on the phone's Weather tab; HUD weather/power/flood chip.
- Non-veg (chapter 3): chicken curry in the handi (`src/game/curry.ts`: onions, stir every ≤6 s while browning, golden then chicken, 45 s simmer, 5 plates); anda omelette (`src/game/omelette.ts`: 2 eggs, pyaaz-mirch, whisk rhythm, pour, flip once at golden, slide onto a thali). Station on the serving counter's left end (`NonVegStation` in `src/scene/Monsoon.tsx`).
- Scene actors: `content/scenes.json` scenes may list `actors` (named looks in `SCENE_LOOKS`, paths, poses, carried props) and `vehicles`; a mission `effect` (e.g. `neighbours_rebuild`) happens when its scene ends.
- Hot food: chai stays warm 30 s, food on a thali 45 s; after that quality drops 1 a second (chai up to 40, food up to 35).
- Economy (`src/game/economy.ts`): cost per serving from the content data; a test keeps every dish at a 30%+ margin. Shown on the phone's Menu tab.
- Autosave every in-game hour; Continue resumes at that time with the day's takings.
- Cinematic scenes are data (`content/scenes.json`): camera shots with captions and customers spawned on cue. `"player"` as a shot target hands the camera back. A mission's `scene` field plays one when it completes.
- People (`blender/scripts/people.py`): real skinned characters, not jointed parts. The body is one smooth mesh (Skin + Subdivision modifiers over a skeleton graph, with fingers, thumbs and feet); the head is a sculpted sphere with nose, ears, eyes (iris, pupil, highlight), lids, brows and lips placed on its measured surface; clothes are their own meshes fitted over the body (`push_out`), with the skin underneath culled; hair and beards grow from the head's own surface and thin to nothing at the hairline. One armature (hips…fingers/thumb/foot, plus face bones jaw, lid_L/R, brow_L/R, lip_L/R) with bone-heat automatic weights. The rest pose holds the arms ~12° out. Optional `var_*` parts as before. Review renders: `python3 blender/scripts/render_person.py <style> <variants> [pose]` (Cycles, into `screenshots/`). Budget ~16–18k triangles per person (hands and hair decimated).
- Runtime (`src/scene/personMesh.ts`): merges the visible skinned meshes into ONE skinned, vertex-coloured mesh on a fresh skeleton (1 draw call). Every bone's `.rotation` is a control in the character's frame (x<0 swings a limb forward), applied as local = R·W⁻¹·D·W by intercepting rotation changes. Poses, blinking (lids rotate), jaw talk/chew, lip-corner smiles, hands and feet are in `src/scene/People.tsx`. `?lineup&spawn=lineup|closeup|portrait` shows everyone for review.
- Model export: `gltf-transform optimize` must keep `--palette false --prune-attributes false --join false --flatten false` or recolourable materials and painted-art UVs are lost; materials that must stay separate need distinct properties. The trucker is a jointed rig (hips, thigh/shin, torso, upper_arm/forearm, head) animated in code; `--flatten false` keeps its hierarchy.

## Rules
0. **Depth and detail are required for everything built.** A feature is only done when every layer is complete:
   simulation rules with tuned numbers and edge cases (running out, full, cancelled, saved and loaded); content in `content/`;
   models and visuals for every state (not placeholders); animation; sound for every action; HUD, prompt and phone feedback;
   Bauji/recipe-card guidance; unit tests; an e2e path; screenshots reviewed; and the "As built" parts of the design doc
   and Build Report updated. Before starting a new stage, audit what exists for missing depth and fix it first.
0a. **All graphics come from Blender, at the highest detail the setup supports.** Every visible model (buildings,
   props, food, vehicles, people, signage, terrain features) is built by a `blender/scripts/*.py` script and exported
   as `.glb`; no hand-placed three.js primitives (boxes, cylinders, planes) for visible geometry. Code may only drive
   effects (particles, water animation, lights) and invisible colliders/hit-boxes. Push detail as far as the budget
   allows (bevels, real modelled parts, wear, LODs for repeats), and review every model with Cycles renders.
0b. **Work in stages from the task list, auditing after every stage** and fixing the gaps before moving on.
   Everything in this project is approved: never stop to ask for permission.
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
- `?spawn=kitchen|tandoor|seating|sink|paratha|lassi|chotu|parking` picks the starting viewpoint.
- `?save` lets a `?shot` test page use localStorage saves.
- `?chapter=2` starts in Chapter 2 (paratha, lassi, families and students unlocked); `?chapter=3` in the monsoon.
- `?spawn=nonveg|generator|storm|fridge` for the chapter 3 places.
