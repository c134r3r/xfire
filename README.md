# XFire — Krossfire Skirmish

A browser-based isometric RTS skirmish inspired by **KKnD2: Krossfire** (1998).
Pure HTML5 Canvas + vanilla JavaScript — no build step. Units and buildings
come from a pre-rendered 3D sprite pack, with procedural sprites as fallback.

## Run it

Open `index.html` in a browser, or serve the folder:

```
npx http-server .
```

`index.html` is **THE XFIRE COLLECTION**, the launcher for all games;
XFire itself is `xfire.html` ("XFIRE - THE ORIGIN"). XFire is designed for
laptop/desktop play with mouse and keyboard.

## THE XFIRE COLLECTION (`index.html`)

The start page: the chosen game fills the screen with a picture straight out of
the game, with its title, a line about it and one Play button; the strip below
holds all of them: eight of the Collection and, in drawn frames beside them, the games of the COMIX Edition
(on a phone held upright: rows of four, the COMIX Edition below). NoDimension is a teaser: it can be
chosen to see its picture, but has nothing to start yet (picture: `tools/teaser/nodimension.py`). NEON REGENT is the last of the eight, greyed out and locked:
it cannot be selected or started from here (`neonregent.html` still opens directly). Changing the game
burns the new picture through the old one, starting at the tile you picked;
fires in the pictures flicker, embers rise and the view leans with the pointer
(`shared/stage.js`, one shader). Without WebGL, from `file://` or with reduced
motion the pictures simply fade.

Mouse, touch (first tap looks, second plays), arrow keys + Enter, or a gamepad
(D-pad / stick, A or Start); the last game played stays selected. Every game
links back here with a single **Zurück zur XFIRE Collection** button and does not
link to the others directly. Pictures: `assets/collection/<game>.webp` (1600x900)
and `<game>-s.webp` (480x270).

The yellow tag at their tiles leads to the COMIX Edition's own page (arrow up from the tiles).

## COMIX Edition (`comix.html`)

The same wasteland, brighter and sillier: printed dots, ink lines, slapstick. The start page is a comic page,
one panel per game: BAXHAND and BAXDrive. Look: `shared/comix.css` (instead of `shared/ui.css`), pictures: `assets/comix/`.
What makes a game part of the edition: `docs/comix-edition.md` (German).

## Shared by the games (`shared/`)

NEON REGENT stands on its own; the other games and the launcher share:

- **`shared/band.js`** - the music, and the heavy shots. About 35 instruments (drum kit, taiko, bass,
  palm-muted and ringing guitars, strings, brass, choir, synths, explosions, tank guns, rifles) are computed once
  per note with an OfflineAudioContext and then played like recordings, through one computed room. Nothing
  is downloaded. A game hands over a table of chords and players (`Band.songs`, format at the top of the file) and
  says how hot it is (`band.level(0..1)`): players join and leave with the fight. Used by XFIRE, IRONCLAD,
  WARHEAD, DUSTLINE, BAXHAND and BAXDrive; UNDERWORKS takes drums, bass and guitars from it under its chip tunes.
  LONGSHOT has its own three pieces. `node tools/collection-tests/music.js [game] [song]` renders
  every song at every heat and checks loudness, peaks and width (`OUT=folder` writes wav files to listen to).

- **`shared/forge.js`** - one WebGL2 renderer. Lights that throw shadows, ground
  baked from a height field (sand, rock, gravel, craters, tracks, oil), GPU
  particles, bloom, shock waves, heat, day and night. A game keeps drawing its
  figures on a 2D canvas; Forge lights that layer and puts the world around it.
  `Forge.kit` is the small toolkit below it (programs, textures, targets) for
  games with geometry of their own.
- **Smooth motion** (also in `shared/forge.js`) - `Forge.ticker` turns any refresh rate
  into whole 60 Hz steps; displays faster than that show everything between its last two
  steps. `Forge.ladder` counts the pictures that miss their refresh and acts from one in
  ten: first half the pace on a fast display, then less quality.
- **`shared/painter.js`** - a stand-in for the 2D canvas that draws the same calls on the
  GPU (XFIRE): nothing is copied per frame, pictures are uploaded while the map loads.
- **`shared/sheet.js`** - reads the baked sprite sheets of XFIRE, IRONCLAD, WARHEAD and
  DUSTLINE: every cell cut to its visible part, packed tightly, stored as AVIF. A cell is
  cut out and painted in its team's colour when it is first drawn, so sprites nobody sees
  cost no memory. Needs Chrome 85, Firefox 93 or Safari 16.4; older browsers get the drawn art
  (XFIRE, IRONCLAD), plain markers (DUSTLINE battles) or no turrets (WARHEAD).
- **`shared/ui.css`** - fonts (Barlow), colours, buttons, plates, keys. Menus opt in
  with `class="ui"`, readouts over a running game with `class="hud-ui"`; `--accent`
  sets a game's colour.
- **`shared/util.js`** - `clamp`, `lerp`, `rand`, `randi`, `mkCanvas`, `rgba`, `shade` for
  IRONCLAD, UNDERWORKS, WARHEAD and DUSTLINE; load it before the game's scripts.
- **`assets/sprites-hq/desert-props.bundle.js`** (XFIRE, DUSTLINE), **`assets/keyart.webp`**
  (XFIRE, WARHEAD).

Every game but LONGSHOT, BAXHAND and BAXDrive (3D scenes; they say so in their menus) still runs without
WebGL2: it then draws its plain canvas picture. The
renderer picks its quality by itself, remembers it, and switches off where even the
lowest step is too slow. Shaders, close-up textures and unit pictures are prepared
behind the menu or the loading bar, so their first use does not cost a frame.
The player's own choice is "Effects: auto / on / off" (`Forge.setting`): a button
in the pause menu, in XFIRE a field in "Skirmish setup". It counts for all games
and applies at the next start; the line beside it says why the effects are off.
All menus and dialogs work from the keyboard: Tab, Enter and Space; what lies
behind an open screen is out of reach (`inert`).

Does it stutter? `?perf=1` on any game page shows refresh rate, late pictures, script
and GPU time, quality level and graphics card (`shared/perf.js`).

**Phones.** Nobody gets the keyboard as a wall of buttons: each game does by itself what a thumb is bad at (aiming,
firing, reloading, running into place) and leaves the one or two decisions that make the game. What the
thumbs do stands in the menus and under each game below. XFIRE, IRONCLAD and UNDERWORKS play lying, the others both ways.
Layouts are checked at what Safari's bars leave of the screen (750x342, 390x664), not only at the size of the phone.

For tests: `?forge=0` / `?forge=1` switches WebGL off / on (also on software
renderers), `&flevel=0..3` pins the quality, `&fpx=0.4` caps the picture at 0.4
megapixels, `&fres=0.4` bakes the ground smaller. Checks of the launcher,
XFIRE, IRONCLAD, UNDERWORKS, WARHEAD, LONGSHOT, BAXHAND and BAXDrive, each without and with WebGL (keyboard use
without only):
`node tools/collection-tests/run.mjs`. Main-thread and processor time per frame:
`node tools/collection-tests/frame-cost.js <game>.html`. Bytes, seconds and memory until a
game is ready: `node tools/collection-tests/load-cost.js [game]`. Both take
`ROOT=/another/checkout` to compare with an older version. Lint with DUSTLINE's rules:
`node tools/collection-tests/lint.js` (how to get ESLint is in its header). Pacing on
made-up displays from 50 to 240 Hz: `node tools/collection-tests/pace.js`.

## DUSTLINE (`dustline.html`)

War for the pipelines: a turn-based campaign over 22 wasteland regions with
real-time field battles, mechanically in the tradition of strategy/action
hybrids of the Amiga era, set in the XFire world. Made for a big screen, and playable on a phone.

- **Phones** (`05c-touch.js`): tap an army, tap where it goes; `Send half` is a switch. In battle everybody is picked at the
  start: a tap on an enemy attacks, on the ground moves, a squad button leads that squad alone, `Volley` is a
  button, a drag looks around and the view otherwise stays with the troops. In raids the left thumb runs,
  the right one jumps, one button ducks; the runner fires and plants the charge by himself.

- **Campaign map**: move armies region by region. Oil fields (+60), towns
  (+25) and the capital (+40) pay only while a chain of your own regions links
  them to your capital - cut the enemy's pipelines, guard yours. Recruit at
  the capital (overflow musters next door). Events: Series 9 drones land and
  hold ground, supply drops (+150 oil), dust storms that pin armies.
- **Convoy raid** (minigame): an unmoved army next to an enemy pipeline can
  raid it once a turn - run along the moving tanker convoy (A/D, W jump,
  S duck under gantries, F fire), grab drums, reach the cab to steal up to
  120 oil. Auto-resolve: 55% for half.
- **Bunker assault** (minigame): moving into an empty enemy town or capital
  means storming it - one life per infantry (max 5), clear MG nests, hold E
  at the blast door. Each death costs one infantry; auto-resolve available.
- **Sprites**: DUSTLINE ships its own 4x bake (`assets/sprites-hq/`, only the
  roles it draws); everything else in the Collection stays at 2x. Rebake:
  `BAKE_OUT=4 BAKE_DIR=assets/sprites-hq node tools/asset-baker/bake.mjs --only <role>`
  per role (about 15 min for all), then `python3 tools/asset-baker/pack-hq.py`.
  The packer keeps only the frames DUSTLINE draws (`SHOWN` in it).
  Cells are cached up to 160 MB and shrunk through pre-filtered mips.
- **Field battle**: three squads - infantry (volley on SPACE), raiders that
  run down infantry and guns, artillery aimed with the mouse. Some regions
  are fought across an oil channel with a single bridge that artillery can
  bring down. Rocks give infantry cover. Retreat with R; after 4 minutes the
  defender holds. Every battle can also be auto-resolved.
- **Props**: trailers, gantries, bunker, rocks, pipeline and bridges are 3D
  models baked with soft area light (`tools/asset-baker/lib/props.js`). Rebake:
  `node tools/asset-baker/bake-props.mjs --samples 40 [--only tankerA,cab]`
  (about 7 min for all), then `python3 tools/asset-baker/pack-props.py`. The PNG
  masters are not in the repo, so a fresh clone needs one full bake before `--only`.
- Field battles are lit on the GPU (`05b-battle-gl.js` on `shared/forge.js`): low sun,
  long shadows, craters, burning wrecks, the oil channel as a trench.
- Graphics reuse the XFire 3D sprite pack; map and battlefield are lit height
  fields, and horizon, light and bloom are rendered at full device resolution.
  Type: Barlow and Barlow Condensed (OFL, `assets/fonts/`). Music: three pieces
  (menu, map, battle) by the shared band, switchable in the pause menu; the battle plays up with every shot
  and falls back to the strings when the guns are silent.
- Regression scripts: `tools/dustline-tests/`. Open chores: `docs/dustline-todo.md`.
- Code in `dustline/` (core, art kit, audio, campaign, map view, battle, battle view,
  main). The campaign is saved to localStorage after every move and turn.

## Factions

Three mirrored sides, KKnD-style — same roles, different flavor:

| Role        | Survivors       | Evolved          | Series 9       |
| ----------- | --------------- | ---------------- | -------------- |
| Infantry    | Machine Gunner  | Berserker        | Seeder         |
| Anti-inf    | Flamer          | Pyromaniac       | Weed Killer    |
| Anti-armor  | Bazooka Trooper | Homing Bazookoid | Sterilizer     |
| Scout       | Dirt Bike       | Dire Wolf        | Probe          |
| Light veh.  | ATV             | Giant Beetle     | Enforcer       |
| Battle tank | Anaconda Tank   | Scorpion         | Sentinel       |
| Heavy       | Juggernaut      | War Mastodon     | Annihilator    |
| Artillery   | Barrage Craft   | Missile Crab     | Tremor         |

## Economy

1. Build a **Power Station** — each one boosts the output of all your
   derricks by 25% (up to two count).
2. Build **Oil Derricks on the dark oil patches** scattered across the map.
   Each derrick pumps funds directly into your treasury until its patch
   runs dry — keep expanding to new fields.

## Map events

- **Tech bunkers** (KKnD-style): neutral bunkers glow across the wasteland.
  The first side to reach one claims a random reward — an oil cache,
  stranded reinforcement units, or combat data that promotes nearby units.
  The AI races you for them.
- **Oil fires**: flamers, shells, rockets, exploding vehicles and dying derricks set oil
  patches ablaze (rifles only spark). The fire burns 14 to 19 seconds, hurts everybody in
  it, stops the derrick on it and can leap to a neighbouring patch, three times at most.
  Idle troops step out of the flames; nothing can be built on burning oil
  (`OIL_FIRE` and `OIL_IGNITE` in `game-engine.js`).
- **Scavengers**: mutant raider packs periodically emerge from the map
  edges and attack whoever is in their way.
- **Attack warnings**: incoming enemy waves and raids are announced with
  a banner; hits on your base ping the minimap (press **Space** to jump there).
- Artillery, heavy assaults, flamers and heavy towers deal **splash
  damage** — spread your troops. Rank-3 veterans slowly self-repair,
  and burning buildings smoke when heavily damaged.
- Full audio-visual feedback: order acknowledgment blips, unit-ready and
  construction chimes, research/victory/defeat jingles, denied buzz on
  locked buttons, on-screen banners with minimap pings, and one-time
  onboarding tips for the oil economy and tech bunkers.

## Weapons

Every weapon class has its own projectile look and firing sound: MG
tracers, flame gouts, rockets with smoke trails, cannon shells with
muzzle flash, and arcing artillery shells - with faction flavor on top
(Survivors ballistic brass, Evolved bone needles and acid-green fire,
Series 9 glowing energy lances and zap sounds). Defense towers use the
same system.

## Tech tree

Power Station → Derrick / Barracks → Machine Shop → Research Lab.
The Research Lab upgrades your **Tech Level** (1 → 3), unlocking flamers,
rocketeers, battle tanks, heavy assaults, artillery, the Repair Bay and
heavy towers. Units gain **veterancy** (chevrons) from kills: +15% damage
per rank.

## Movement & pathfinding

Units plan routes with A* over the tile grid (binary heap, no corner
cutting) and then **string-pull** the result, so they drive straight
lines instead of tile zig-zags. If a destination is blocked (water, a
cliff, a building) they head for the closest reachable point instead of
refusing the order. Units **slide along walls** instead of freezing on
contact, vehicles swing their hull round before accelerating, busy units
shove idle ones aside, and a progress watchdog re-plans or calls a
crowded formation slot "arrived". Group orders spread into a formation
that faces the direction of travel, with slots assigned so units don't
cross each other's paths. **Shift + right-click** queues waypoints.

The simulation runs on a **fixed 60 Hz timestep**, so fire rates, build
times and movement stay in sync on any monitor (previously a 144 Hz
screen made everything except movement run 2.4x faster).

## Combat model

- **Ranges are measured to the target's hull/footprint**, so short-range
  units (flamers!) can actually hit big buildings.
- Units **chase with pathfinding**: a target behind a wall or around a
  building is approached properly instead of grinding into the obstacle.
- **Rock-paper-scissors damage table** (weapon vs. infantry / vehicles /
  buildings): rifles shred infantry but plink off armor, rockets and
  cannons crack vehicles, artillery levels bases. Damage numbers show it:
  yellow = effective, grey = shrugged off. Tooltips and the selection
  panel list each unit's strong/weak matchups.
- **Ballistics**: rounds that hit track their target; misses land beside
  it and kick up dirt. Small, fast infantry are hard to hit with rockets
  and shells. Artillery shells land where the target *was* - moving units
  can dodge them, and a ground marker shows where a shell will land.
- **Retaliation**: idle units fire back when shot and nearby squad mates
  join in; units on a move order keep moving (a retreat stays a retreat).
- **Attack orders**: every selected unit attacks the clicked target from
  its own range (artillery stays back, flamers close in). On the way they
  shoot whatever comes into range - turrets swing freely, fixed guns take
  shots in their direction of travel - but never stop driving toward the
  clicked target. Once it is destroyed they hunt further enemies (units
  first, then buildings) within 8 tiles of where it stood, then hold.
- **Base defense**: when a building is hit, idle combat units within 16
  tiles move in. Near defense towers they fight only from inside the
  towers' reach (one tile short of tower range), so every raider that
  trades shots with them also takes tower fire; targets that can't be
  hit from there are left to the towers. Without towers they defend
  within 9 tiles of the struck building. Afterwards they return to their
  post. Units on a player order are never pulled away.
- **Guarding a building**: with units selected, the pointer turns into a
  **shield** over your own buildings; a click (left or right, or a tap)
  sends the units there. They take posts around it and are no longer idle
  army (Q skips them). Raiders that are seen within 9 tiles of its walls
  are met outside, up to 6 tiles out; whoever shoots at the building or
  its guards is chased up to 10 tiles, which reaches artillery. After
  that they always return to their posts, also from the Repair Bay. Any
  other order ends the duty. Clicking the building again, or Shift+click,
  selects it.
- **Repairing buildings**: select a damaged building and press **Repair**
  (key **B**, which also works on the building under the mouse; a wrench
  button on touch). Full repair takes **half the building time** and
  costs **half the price**, less damage proportionally less (the HQ is
  priced as if it cost 1500). Work waits for 3 seconds after every hit
  and while the oil is out, then goes on by itself.
- **Repair retreat**: with a Repair Bay, vehicles below 20% HP that are
  defending (fighting without a player order) fall back to the nearest
  bay, get patched up and return to their post (green cross on the
  health bar). Vehicles sent on an attack by the player keep fighting.
  Infantry can't be repaired and never retreat. Its buildings
  the computer player repairs only now and then: after each attack it
  decides once (25 / 45 / 70 % on easy / normal / hard), starts 4 to 24
  seconds later, one at a time - a wrench shows it, so strike again.
- **Target priority**: auto-targeting prefers threats already in range
  and targets the weapon is good against.
- Population cap of 70 (AI cap scales with difficulty).

## Rock walls & line of sight

Long rock-wall ridges cross the wasteland: impassable, and they **block
direct fire** - shells and tracers stop at the cliff face. Only the top
tech-3 units (Heavy Assault and Artillery) lob their shots **over** the
walls, which makes them true siege weapons and turns ridges into
defensive terrain worth fighting for. Towers and regular units must find
a clear line; idle units won't waste shots on targets hidden behind rock.

## Fog of war

The map starts under a black shroud. Your units and buildings reveal
their surroundings; ground you have scouted but no longer watch falls
back under a dark veil, and hostile units or buildings are only shown
(on the map and the minimap) while they are inside your line of sight.

## Sound

All sound effects are synthesized from layered, physically motivated
recipes and baked into a sound bank at load (`sfx.js`, ~1-2 s in the
background via OfflineAudioContext), each in several variations so
repeated shots never sound identical:

- **Weapons**: rifle and heavy-MG reports (supersonic crack, muzzle body,
  low thump, rolling tail, action click), cannon (sub boom, blast, breech
  clank, long rumble), artillery with an incoming shell whistle before
  impact, rocket launch whoosh, flamethrower roar with crackle, and arc /
  plasma discharges for Series 9.
- **Impacts and deaths**: metal pings, dirt and gravel hits, ricochets,
  flesh hits, multi-stage explosions with debris rattle, building
  collapses, human / beast cries and robot power-downs.
- **Spatial mix**: stereo pan from screen position, distance falloff with
  air absorption (far battles sound muffled), an outdoor reverb with rock
  slap-back, per-sound voice limits and a master compressor.
- **Voices**: units answer over a field radio (squelch, band-limited
  speech-like chatter per faction: human, mutant growl, vocoded machine),
  and a spoken announcer reports key events ("Unit ready", "Our base is
  under attack", ...) - toggle in the pause menu.
- **Ambience**: looping desert wind under the battle.

The soundtrack (`audio.js`) is one long piece for the shared band (`shared/band.js`):
strings and low drums over the base, the full band with guitars and brass when battle
heat rises. The pause menu has a mixer for music / effects / voices.

## Atmosphere & battlefield persistence

The wasteland is dressed with smooth tonal terrain patches, scattered
rocks, bleached bones, dead brush and cracked earth; water gets shore
foam, the viewport a soft vignette and drifting dust. Fights leave marks:
destroyed vehicles become smoking charred wrecks, infantry leaves splats,
and razed buildings leave scorch marks with rubble - all fading out over
time. Explosions push shockwave rings, spawn lingering ground fire and
shake the screen.

## Guided start

New players get an on-screen **objective chain** (toggleable in the
settings): build a derrick, barracks, machine shop, train an army,
research, grab a bunker, destroy the enemy. Golden arrows point at the
nearest oil patches and bunkers, every oil patch lights up while you are
placing a derrick, and each sidebar button shows a hover tooltip
explaining what the building or unit is for. The default starting oil is
5000 so you can get going immediately, and the AI plays at a human pace:
it takes a moment to orient itself, issues one build order at a time and
never attacks in the opening minutes.

## Player comforts

- **End-of-match scoreboard**: units built/lost, enemies destroyed,
  buildings razed, oil earned, bunkers claimed and surviving veterans
- **Veteran promotions** celebrate with a golden burst and jingle
- **Right-click a unit button** to cancel the last queued unit (full refund)
- When the enemy is down to its last few stragglers, they are pinged on
  the minimap ("Enemy remnants located") - no end-game hide-and-seek
- A low-funds warning points you back at the oil when you are broke
  without a working derrick
- **F1** opens a full controls reference in-game; your menu settings are
  remembered between sessions

## Controls

| Input                      | Action                                         |
| -------------------------- | ---------------------------------------------- |
| Left click / drag          | Select / box-select (Shift adds)               |
| Double-click               | Select all units of that type on screen        |
| Right click                | Move / attack the target under the cursor / set rally point |
| **Shift** + right click    | Queue a waypoint                               |
| Click an own building with units selected | Guard it (shield cursor); click again or Shift+click selects it |
| **B**                      | Repair the selected building, or the one under the mouse |
| **A** + left click         | Attack-move                                    |
| **S** or **X**             | Stop                                           |
| **Q** / **F2** / Ctrl+A    | Select idle army / whole army                  |
| **Ctrl+1-9** / **1-9**     | Assign / recall group (double-tap: center); Shift+1-9 adds |
| **H** / **Space**          | Go to HQ / to the last attack                  |
| Mouse wheel / pinch, +/-   | Zoom toward the cursor                         |
| Arrows / screen edge / middle-drag | Scroll                              |
| Minimap left / right click | Jump camera / send the selected units there    |
| **Tab**, **W E R T D F G C V** | Sidebar tabs / sidebar button hotkeys      |
| Right-click a unit button  | Cancel one queued unit (refund)                |
| **Shift** while placing    | Place several structures                       |
| **Alt** (hold)             | Show all health bars                           |
| **P** / **Esc**            | Pause / cancel                                 |
| **F1**                     | Controls overlay                               |

On a phone: drag the map, tap a unit or **ARMY** (everybody), then tap where they shall go or whom they
shall attack; **x** lets go. A building is tapped in the sidebar, pushed to its place and set with **BUILD**
(red: does not fit). The house jumps back to the base, two fingers zoom.

The cursor always tells you what a click will do (move, attack, guard,
can't go there, rally point), and the footer spells out the current mouse
actions.

## Graphics

With WebGL2 (`battle-fx.js` on `shared/forge.js`) the whole map becomes one lit
height field, baked while the loading bar runs. Rock ridges are ray-marched from
it into sprites, so units still pass behind them. Muzzle flashes, fires, lamps and
explosions light the ground and the units around them, craters and tracks stay, and
a full day passes in 16 minutes. The list below describes the picture without it;
units, buildings and the interface are the same in both.

- **Terrain**: a noise-painted wasteland texture (sand, dirt, rust,
  wet shores, rubble around cliffs) with organic water bodies, foam and
  depth, scattered boulders / scrub / bones / scrap / tire tracks, glossy
  oil pools, and rock ridges as depth-sorted 3D outcrops (units behind a
  cliff are hidden by it). Tiles are now drawn exactly where the game
  logic places them (the old renderer was offset by half a tile).
- **Units & buildings**: modelled from lit 3D primitives (sloped armor,
  real wheels and tracks with road wheels, turrets with mantlets and
  muzzle brakes, walk cycles for infantry and beasts), with **team colors**
  painted on every unit and structure so friend and foe read instantly.
  Rendered supersampled and stored at 2x for crisp zoom and HiDPI.
- **Effects**: additive glow sprites instead of slow canvas shadows -
  fireballs, smoke columns, sparks, debris, shockwaves, ground light,
  muzzle flashes, recoil, hit flashes, craters, tracer streaks.
- **HUD**: top bar with oil + income/s, population, tech and time; an
  always-available tabbed build sidebar (units are routed to the least
  busy producer automatically, with progress wipes and queue badges);
  a selection panel with portraits and counter info; an isometric
  minimap that matches the camera orientation.

## 3D asset pack

`assets/sprites/` holds a pre-rendered sprite pack: every unit (16
directions, walk/stride frames), every turret and every building of all
three factions, rendered from real 3D models with three.js. Each sheet
comes with a team mask, so one render is tinted for any player color when
it is first drawn. The game loads the pack during the loading screen and falls
back to the procedural sprites for anything missing; *Skirmish Setup →
Graphics* switches between the two.

What the renderer does to make a sprite look like an object rather than
a drawing:

- **Sky occlusion**: each cell is lit from 16 directions across the sky
  dome, with and without shadows; the ratio darkens crevices, the
  underside of fenders, the gap behind road wheels, and leaves a soft
  contact shadow on the ground under the model.
- **Weathering in the shader**, keyed to the object-space position so it
  sticks to the vehicle in all 16 directions: camouflage blotches, faded
  and stained paint, streaks down vertical plates, chipped paint, dust
  that is thick near the ground and thin on upward faces, panel seams
  for the machines (`lib/styles.js` holds the per-faction settings).
- **Chamfered edges** on every solid, a soft sun shadow, and only a
  faint contour instead of a cartoon outline.

Models are built from real layouts rather than boxes: open track loops
with road wheels, sprocket and idler inside them, sloped glacis plates,
engine decks, exhausts, stowage; infantry with jointed arms and legs
carrying their weapons; beasts with segmented carapaces and legs that
plant on the ground; concrete buildings with parapets, formwork joints,
recessed windows, roof plant, lattice masts, tanks and pipework.

**Construction stages.** Every building sheet carries four more frames
after its two idle frames: *site* (footings poured or pit dug, materials
delivered), *frame* (steel skeleton, bone rib cage or alloy lattice of
every main volume), *shell* (raw, unpainted volumes inside scaffolding)
and *fit-out* (finished and dark, one scaffold bay left). They are
derived from the finished model in `lib/construction.js`, which finds
the main volumes by size, so a new or changed building gets its stages
for free. The game dissolves from one stage into the next; with the
procedural sprites it falls back to the old rising-clip effect.

Rebuild the pack after changing a model:

```
cd tools/asset-baker && npm install        # three.js
node tools/asset-baker/bake.mjs            # all sheets (~20 min); --only tank, --faction evolved
node tools/asset-baker/bake.mjs --ironclad # top-down sheets for ironclad.html
python3 tools/asset-baker/pack.py          # trimmed AVIF sheets in bundles (numpy, Pillow 11.3+); add a faction or ironclad for one
node tools/asset-baker/preview.mjs out.png tank:survivors b:hq:survivors   # look at a model while working on it
```

Where things live in `tools/asset-baker/lib/`:

- `kit.js` primitives and materials, `parts.js` shared assemblies
  (tracks, guns, stowage), `iso.js` the renderer.
- `survivors.js`, `evolved.js`, `series9.js` vehicles and turrets,
  `infantry.js` the shared soldier rig, `survivorBuildings.js` +
  `buildings.js` the Survivors base. `models.js` still holds the
  Evolved and Series 9 buildings in their older, simpler geometry.
- `ironclad.js` the top-down vehicles for IRONCLAD.

Mounts, anchors and footprints are unchanged, so sprites line up with
the engine exactly as before.

## Hover info

On desktop, resting the mouse on a unit, building or tech bunker shows a
German info card: what it is, what it is good for, strengths and
weaknesses, live HP and production status.

## IRONCLAD - Desert Assault (`ironclad.html`)

A standalone top-down tank shooter, started from the collection launcher.

- **Lit on the GPU** (`shared/forge.js`): the desert is a baked height field with
  dunes, tracks and cracked rock; headlights, flashes and fires light it and throw
  shadows. The next desert is built behind the menu.
- **Fast**: 60 Hz fixed timestep, ~260 px/s tank with inertia, boost to
  ram and crush light vehicles, camera leads toward the aim.
- **13 enemy types + Warlord boss** (every 5th wave, 4 attack patterns,
  enrages at 50%): buggies, raiders, armored cars, kamikaze bombers,
  chargers, tanks, snipers (laser sight), dozers, mortars, APCs that
  split, mine layers, rocket trucks, gunships (fly over rocks). Waves
  arrive in squads; ground units path around rocks via a flow field.
- **12 power-ups**: Rapid, Spread, Rail, homing Rockets, Laser, gun
  Drones, Shield, Overdrive, Repair, Airstrike, Bullet Time, Nuke.
  Timed ones stack and combine (laser + spread = triple beam).
- **Explosions** are layered (flash, light, fireball, shockwave, sparks,
  burning debris, smoke, embers) and burn scorch marks into the sand;
  wrecks burn out and stay as husks. Red barrels chain-react, crates
  always drop a power-up.
- Combo multiplier up to x8 with callouts, hit-stop and screen shake on
  big hits, off-screen arrows, radar, slow-motion death cam.
- Touch: the left thumb drives, the gunner aims and fires by himself, one button boosts and rams;
  dragging on the right aims by hand. Compact phone HUD, and an
  adaptive particle budget for slow devices.
- **Pre-rendered vehicles**: every vehicle, turret, barrel and crate is
  baked from a 3D model as 16 lit views (`assets/sprites/ironclad.bundle.js`,
  built by `tools/asset-baker`). A vehicle is drawn from the nearest view
  and turned by the few degrees that remain, so the sun and the shadows
  stay put while it rotates. Colors come from a paint mask, so the enemy
  table still decides them. If the bundle is missing, the game draws the
  old canvas art instead.

## IRONCLAD - Underworks (`underworks.html`)

A dark SNES-style run-and-gun platformer set in the same world, started
from the collection launcher. Three levels, each harder than the last (tougher
troops, faster fire, faster shots); finishing a level unlocks the next
in the menu, and NEXT LEVEL carries the score on.

**Music** - level 1 has two themes: a new guitar one (chiptune lead over a
palm-muted, distorted power-chord riff, synthesized, no samples) and the
classic one. Switch with `MUSIC` in the menu (saved locally). Chip voices carry the tunes, drums, bass and
guitars come from the shared band; the classic theme stays pure chip.

**Solo keys** - `W A S D` run, aim up and crouch, `.` jump, `M` fire, `N`
smash, `,` dash, `P` pause, `T` mute. All but pause and mute can be rebound
in the pause menu under Controls (saved locally). Arrows, `SPACE`, `J K L`,
`Z X C` and `SHIFT` work too while not given to something else.

**Controllers** - PlayStation (DualShock 4/DualSense), Xbox and other pads
work through the browser's Gamepad API (Bluetooth or USB; press a button
once so the browser sees the pad). D-pad/left stick move, cross jumps,
square or R2 fires, circle smashes and R1/triangle dashes (solo), OPTIONS
pauses; jump/fire buttons can be rebound on the key screen. In co-op the
first pad that presses a button is P1, the second P2; keyboards keep
working alongside. Menus: D-pad + cross, circle goes back. Rumble on hits.
A disconnected pad pauses the game.

**Lives** - every pilot starts with 5 lives. Each death costs the pilot
one; at 0 it is GAME OVER (solo) and you can retry the level. The rare
`1UP` power-up drop (very rare) adds one for both pilots. In co-op each pilot has
an own count: a pilot who runs out sits out while the partner plays on,
and is back with 1 life at the start of the next level. Both out = GAME
OVER.

**Idle animation** - stand still for 2 s and the pilot does a backflip or
a few squats.

**Co-op (2 players, one keyboard)** - pick `2 PLAYERS · CO-OP` in the
menu (keyboard only, not offered on touch). A key-check screen follows:
every key lights up while held, and keys can be rebound (saved locally).
Solo play uses its own keys.

- P1: `W A S D` (aim up / crouch), `SPACE` jump, `F` fire.
- P2: arrow keys, `.` jump, `/` fire. Pilot 2 is a woman in rose armor.
- No smash and no dash in co-op: jump + fire only.
- One shared camera on the midpoint; screen edges are soft walls, a pilot
  who drops out of view is pulled to the partner.
- Separate armor bars; a fallen pilot rejoins at the partner after ~3 s
  with half armor. Both down: back to the checkpoint (boss: restart).
- Score, combo, 1UP, nuke and repair are shared; weapon upgrades and the shield belong to the pilot who grabbed them (lost on death). Enemies and bosses have 1.5x
  health and go for the nearest living pilot. Shots into a reeling enemy
  finish it, 7 hits break a shield, a staggered boss takes triple damage.
- Hoverbike: both ride side by side on the same track.

**Level 1 - The Pit**

1. **Crash Site** - surface run at dusk. A 5 s intro shows the pilot
   climbing out of the burning Ironclad tank (chiptune jingle, skippable).
2. **The Shaft** - rope descent: swing, shoot in 8 directions, avoid
   blade bars and spiked outcrops in near darkness.
3. **Underworks** - factory run with conveyors, crushers, ceiling
   turrets, a stomp-through floor hatch and two lockdown arenas.
4. **Magma Tunnel** - auto-scrolling hoverbike chase: jump gaps and
   barriers, duck pipes, shoot drones.
5. **The Warden** - two-phase boss (the mech from the XFire menu art);
   in phase 2 the floor melts and it hovers over moving platforms.

**Level 2 - Cryo Vault** (ice)

1. **Frozen Docks** - slippery ice sheets, freezing brine, icicles that
   drop when you pass under, cryo vents and snipers (they paint you with
   a laser sight, lock on, then fire one fast round).
2. **Freight Lift** - ride a lift up a shaft; it halts three times and
   only moves on once the boarding wave is dead.
3. **The Vault** - presses on ice, a stomp hatch into a low vault and
   two lockdowns (the second has three waves).
4. **Cryo Sentinel** - fires shard fans, raises ice spikes under you and
   rams across the room at shoulder height (duck or dash). Phase 2
   freezes the floor and brings down icicle hail.

**Level 3 - Reactor** (toxic)

1. **Acid Works** - acid pools crossed on moving platforms, timed
   zapper gates, toxic vents, leaping mutants and grenadiers.
2. **Sludge Canal** - faster hoverbike chase with zapper gates to time.
3. **Reactor Ring** - the hardest run: zapper rows on a reverse
   conveyor, a long acid cascade, sniper towers, two lockdowns.
4. **The Overseer** - homing plasma orbs (shoot them), claw slams with
   shockwaves, and a live floor that forces you onto the platforms.
   Phase 2 adds a beam sweep and summons mutants.

- **Shoot, then smash**: enemies reel (★) at low health; a SMASH
  finisher sends them flying (Battletoads-style oversized fist, hit-stop)
  and drops armor. Shield troopers only break to a smash; bosses
  stagger after enough damage.
- Movement: variable jump with coyote time and buffering, wall cling and
  wall jump, dash with i-frames, stomp, drop through platforms.
- Fair difficulty: checkpoints per section, pits and liquids cost armor
  and put you back on safe ground.
- With WebGL2 (`underworks-fx.js` on `shared/forge.js`): relief backdrops and tiles,
  lamps and flashes that throw shadows of floors and walls, GPU particles, bloom.
  Without it:
- 480x270 pixel rendering with a darkness layer lit by muzzle flashes,
  lava, lamps and explosions; glowing enemy eyes, white hit flashes,
  per-area weather (snow, embers, spores), foreground parallax, color
  grading and soft scanlines.
- Synthesized sound: chiptune with pulse-width leads, vibrato and echo;
  a reverb sized per area; looping ambience (wind, hum, rumble);
  footsteps by surface.
- Touch: the left thumb runs (pull down to crouch) on a pad that keeps its place, the whole right side jumps: hold for higher, tap again in the
  air to dash. The pilot aims and fires alone; when an enemy reels, one button turns yellow and smashes it from a few steps away.

## WARHEAD - Wasteland Pinball (`warhead.html`)

An original pinball table in the XFire wasteland, started from the
collection launcher: the Survivors hold a ridge against the Series 9 machines. Plain
scripts in `warhead/`, no build step, works from `file://`.

- **Table:** two flippers, slingshots, three pop bumpers ("reactor
  cores"), W-A-R top lanes with lane change, a left orbit with spinner,
  two plastic ramps (SUPPLY RUN, RIDGE RUN), a wire habitrail, the BUNKER
  scoop behind a three-target BARRICADE, three COMMAND targets, the AMMO
  hole, a kickback, a shooter lane with a plunge stop for the skill shot.
- **Rules:** clear the barricade to light the lock, lock 3 balls for
  WARHEAD MULTIBALL (jackpots on both ramps, 3 jackpots light the super
  jackpot on the cannon). Ramps charge the ARTILLERY; the AMMO hole then
  loads the cannon, which sweeps the table: press LAUNCH to fire the ball
  at the lit COMMAND target. Two orbits light a mission at the bunker
  (CONVOY, MELTDOWN, BREACH, BLACKOUT); won missions light extra ball.
  Combos, bonus multiplier, ball save, tilt with warnings, bonus count,
  high scores with initials.
- **Specials** (`warhead/05b-specials.js`): completing W-A-R starts the
  next of three timed attacks on the table (held back while a multiball
  or mission runs). SENTRY GUN: a turret swings out of the right wall,
  tracks the ball with a red laser sight, warns while it locks on and
  fires short bursts; each hit knocks the ball off course a little (small
  enough that the flippers can still save it, never below the
  slingshots). Three COMMAND hits destroy it. MINEFIELD: five mines arm on
  the playfield, rolling over one blows it, throws the ball sideways and
  scores; clear all five. BARRAGE: shells are called in near the ball,
  each target is marked a second before impact and the blast pushes every
  ball nearby; survive it.

- **Physics** (`warhead/03-physics.js`): 720 Hz substeps, capsule and
  circle colliders, flippers as moving surfaces (the contact point's
  speed goes into the bounce, so cradling, post passes and timed shots
  work), ramps as 1-D rails with a height profile (too slow and the ball
  rolls back out), ball-to-ball collisions on the playfield and along the
  ramps (a ball rolling back down meets the next one coming up; the
  bunker rail and the ridge ramp share their return lane), nudging.
- **Look (3D):** the physics stays in the table plane; only the view is
  3D (`warhead/07b-scene.js`). A camera looks at the table from the front
  and above with mild perspective (steeper on tall screens so a phone held
  upright is filled). The painted playfield (sunset sky, the XFire key art
  as centre art, lamp inserts on shaded insert panels, apron with rule
  cards) is warped into that view row by row; walls, posts, slingshots,
  the cabinet, ramps and wire rails are extruded solids with shaded
  materials (chrome reflection bands, lit tops, dark feet) and blurred
  shadows plus contact shadows, pre-rendered far to near. The ramps over
  the table are smoked, tinted plastic with dark edges, bright lips and a
  shadow, so they read against the art without hiding the ball. Flippers, pop
  bumpers, targets, spinner, plunger and the raised cannon (the Ironclad
  long-barrel turret on an arm) are drawn live in the same order, and the
  fixed parts in front of each are drawn again over it, so balls disappear
  behind walls and under ramps.
- **Light** (after Underworks): the table sits in shade with soft pools of
  general illumination cut into it, a warm grade and a vignette, all baked
  into the pre-rendered layers. Lit inserts, reactors, explosions and a
  pool around each ball add light live; a bloom pass (where the browser
  has canvas filters) makes bright parts glow, and switches itself off on
  devices that can't hold the frame rate.
- **Photographic look** (`warhead/07c-photo.js`): each ball is a real
  mirror - every pixel is traced as a ray off a sphere into the scene: the
  lit playfield around it with the inserts that are on, reactors, flippers
  and other balls nearby, the backbox (backglass and the amber display), a
  softbox and ceiling tubes overhead, the room and the player; polished
  steel reflects more at grazing angles, explosions light it, a sharp key
  highlight, a little motion blur when it flies. A still ball isn't traced
  again. The playfield is clear-coated: walls, posts, ramps, flippers,
  reactors and balls show faint blurred mirror images in it, the lit caps
  glow in it. Balls throw a soft shadow away from each lamp nearby, lit
  inserts have a hot spot from the bulb and a bevel, unlit ones a glint;
  a glass sheet catches the room light, and fine grain at the top quality
  level. Where pixels can't be read (pages opened from `file://`) the
  balls keep the painted look.
- **With WebGL2** (`07d-mesh.js`, `07e-gl.js`) the table is real
  geometry: ramps, rails and toys as meshes, balls that mirror the table, inserts
  that light the playfield from below and a baked shadow per lamp. The side panels
  (`07f-panels.js`) are the same with and without it. The points below describe the
  canvas version.
- **Resolution:** the canvas renders at the screen's pixel density (at
  least 1.5x for supersampling, up to 3x on phones). If the frame rate
  drops, quality steps down - bloom first, then resolution - and the step
  is remembered for the next visit; if a step doesn't make frames faster
  (a phone in power-saving mode caps them at 30) it is undone and the
  ladder stops.
- **Explosions:** every award of 100,000 or more goes off where it was
  earned (the ramp that was made, the target that was hit): flash, shock
  ring, fireball, bouncing sparks, embers, thin smoke, a scorch mark and
  the points rising out of it, sized by the award (a super jackpot is far
  bigger than a skill shot). Fire and light are additive and short, smoke
  is thin, and a clear ring is kept around every ball, so play stays
  readable. Amber 128x32 dot-matrix display with its own font; backglass
  from the XFire key art.
- **Sound:** synthesized solenoids, bumpers, ball roll that follows the
  ball's speed, explosions in a concrete hall, and a piece for the shared band that adds players for
  missions and multiball.
- **Controls:** `Shift`/`Z`/`←` and `Shift`/`/`/`→` flippers, `Space`
  plunge (hold and release) / fire the cannon / nudge, `↑`/`W` nudge,
  `P` pause, `M` mute. Touch: left and right half of the screen are the
  flippers, the LAUNCH button sits over the plunger (it only takes the
  touch while there's something to launch, otherwise that's the right
  flipper), a two-finger swipe up nudges, a pause button sits top right.
  A phone held upright with room under the table (full-screen or
  home-screen app) gets FLIP / LAUNCH / FLIP pads there, so thumbs don't
  cover the flippers. On its side, the display moves into the strip
  beside the table; the layout respects notches (safe areas) and the game
  asks for full screen where the browser allows it.
- Table layout, rails and lamps: `warhead/01-table.js`; rules:
  `warhead/05-rules.js`. `window.__warhead` exposes the state for
  headless tests.

## LONGSHOT (`longshot.html`) — in development

A sniper on a ridge over a burnt city. Seen from behind the sniper the mutants are
only glowing dots; the scope brings them close enough to shoot. Endless waves, best
score kept. Needs WebGL 2; works from `file://`. Open work: `docs/longshot-todo.md`.

- **Two views, two tools:** outside the scope you see everything but cannot shoot, in
  the scope you see one street. Both look at the same spot when you switch.
- **Bullet:** a real projectile (520 m/s) that falls, takes time and drifts with the
  wind (from wave 3). The scope measures the range; the marks 3 to 6 are the drop at
  300 to 600 m, computed from the same formula the bullet flies by, at every zoom.
  The rifle is zeroed at 200 m. Lead what moves.
- **Rifle:** 5 rounds, bolt action, sway, 4 seconds of held breath, zoom 6 / 10 / 16 / 24.
- **Rocket launcher** (key 2): one round, 5.6 s to load, its own scope and marks. Two hits
  for a tank, one for anything else.
- **Machine gun** (key 3): bolted to the nest, iron sights, no scope. 5 s of fire and the
  barrel is too hot; short bursts last longer. Full effect up to 130 m, next to none past 320 m.
  The belt shows the rounds that are left: every shot pulls it on, the last one takes its end into the gun.
- **Vehicles:** motorbikes from wave 5, tanks from wave 7. A tank stops to fire at the ridge
  (duck) and takes bullets only in the glowing vent and the fuel drums.
- **Crates** come down by parachute from wave 2; shoot one open. Magazine +1, reload -12 %,
  bolt -10 % (three times each), breath +20 % (twice), 12 semi-automatic rounds or a burning barrel.
  All upgrades together are worth about one wave.
- **Burning barrel:** hold `G` to see the way it will roll, let go to roll it. It goes off
  when it runs into something (9 m), or later when it is shot.
- **Red barrels** stand at 22 places in the streets and are back with every wave. All barrels, red or
  rolled, set each other off after a quarter second, and rockets set them off too. Three or more
  dead in one chain pay half again.
- **Moods:** every four waves the light turns: sunset, ash storm (short sight, more wind), night.
  Out there look for their eyes.
- **City:** church ruin, water tower, fallen highway, gas station, crane and billboard to find places again.
- **First game:** four hints teach look, scope, breath and range mark; "Show hints again" in the pause menu.
- **Sound:** a voice per kind, everything but the heart muffled on a held breath.
- **Music:** three quiet instrumentals in the manner of 1990s PC games (AdLib FM, pulse waves, tracker),
  computed while playing: *Ash Static*, *Night Circuit*, *Dead Channel*. They take turns by wave, or pick
  one in the pause menu ("Song"); drums and more voices join as mutants climb. As files to listen to:
  `node tools/collection-tests/longshot-music.js [folder]`.
- **Mutants:** husks walk, runners weave, brutes wear armour (aim for the head),
  spitters stay on roofs and lob acid: shoot the sac, shoot the lump, or duck.
  They idle at first; a bullet striking near wakes them. What reaches the ridge hurts you.
- **Hits** are tested against the shapes that are drawn: bodies, machines, walls, holes in walls.
- **Blood:** a hit leaves a wound on the body where the bullet struck and it spreads there; strands fly on with the bullet
  and mark the wall or the ground behind. The wounded leave a trail, the dead a pool. 160 marks at most, the oldest go first.
  Spitters bleed green, armour throws sparks.
- **Clothes:** every husk has its own torn shirt (or none) and trousers, dyed in the shader: no extra shapes to draw.
- **Machine gun barrel** glows as it heats up.
- **Figures** are lumps melted into one skin while loading and bent by their bones on the
  graphics card, in three grades of detail by size in the picture.

Controls: mouse look, right click or `F` scope, left click or `Enter` fire, wheel or
`Q`/`E` zoom, `1` `2` `3` weapon, `G` barrel, `Space` or `Shift` hold breath, `R` reload, hold `S` or `C` to duck,
arrow keys aim, `P` pause, `M` mute. Touch: tap a mutant and the scope opens on it, drag to follow, FIRE; `Duck` when something flies at you,
the weapon bar changes the weapon, two fingers zoom. Loading, breath and the distance take care of themselves.

Files in load order: `00-core` helpers, `01-ballistics`, `02-city` (boxes, ground, ray
casts, streets), `02b-bodies` (every body and machine as a list of parts), `03-mutants`
(behaviour, ragdoll), `03b-vehicles`, `04-game` (rules), `04b-gear` (crates, barrels; up to
here all runs without a picture), `05-audio`, `05b-music`, `06a-mesh` (parts to triangles), `06-gl` (renderer), `07-hud`, `08-main` (input, menus, loop).
`node tools/collection-tests/longshot-balance.js` plays the rules with three levels of skill.

## BAXHAND (`baxhand.html`) — COMIX Edition, in development

Arcade tennis for mutants in the desert, with barbed wire for a net. Cup (three opponents), quick match, or two
players on one keyboard. Needs WebGL 2; works from `file://`. Open work: `docs/baxhand-todo.md` (German).

- **One button:** hold it and the racket goes back, let go and it swings. Longer is harder, but whoever holds
  hardly moves, and after 1.3 s at full power the arm cramps. Let go as the ring round the ball closes
  (the last 0.1 s) for a perfect hit; perfect at full charge is a **turbo ball**. Never let go and he swings by himself, never perfectly.
- **The stick aims** while the ball is hit: sideways the corner, forward deep, back a lob, or a drop shot without charge.
  A late ball is dived for; a high one is smashed.
- **Crates** come down over the wire. A ball through one turns into a turbo ball (without a charged racket it throws
  you back), a bomb (4.6 s of fuse, whoever has it then loses the point, a crater stays until the end of the game), a double
  (two balls, two points) or moonshine (cannot fly straight).
- **The wire** hurts: run into it and you hop about holding your behind.
- **Rage** grows with every hit and faster with every lost point. Full, the next hit is special. Everyone has two
  specials that take turns; the readout says which one is next:

  | Mutant | Racket | Good at | First | Second |
  | --- | --- | --- | --- | --- |
  | Big Gertie | stop sign | power | belly flop: the other one falls over | Leftovers: a bin of kitchen waste, slow and sticky for five seconds or until shaken off |
  | Handsome Hank | banjo | reach, three arms | long arms for eight seconds, every perfect hit a turbo ball | Cold shoulder: the other one and the crowd freeze for a second, hammering the hit button breaks the ice sooner |
  | Lefty & Wright | two frying pans | aim, two heads | hits one ball, two come out | one of the three others, drawn by lot |
  | Spitney | fly swatter | speed | a puddle in the other one's way | Spit and polish: the other half is ice for seven seconds, slow to start, slower to stop |

- **Points:** every ball that dies is a point; four are a game, no advantage. Cup matches go to two games, the final to three.
- **The crowd** smokes, coughs, cheers and heckles; balls that fly into the stands hit someone.

Controls: WASD or arrows run and aim, hold Space (or `Enter`) to hit, `E` or Shift special, `P` pause, `M` mute.
Two players: WASD + Space + `E` or left Shift against arrows + Enter + right Shift. Gamepads work too.
Touch: the mutant runs to the ball by itself. Hold on the right to charge, drag to aim, let go to hit; the special shows up as a
button when it is ready. Whoever wants to run takes the left thumb.

Files in load order: `00-core` helpers, `01-data` (mutants, balls, levels, everything anyone says), `02-ball` (flight),
`03-match` (rules), `04-ai` (up to here all runs without a picture), `05-audio`, `06-mesh`, `07-models`, `08-pose` (figures),
`09-gl` (renderer: ink lines, dots), `09b-effects`, `10-comic` (sound words, bubbles, readouts), `11-main` (input, menus, loop).
`node tools/collection-tests/baxhand-balance.js [matches] [0|1|2|levels]` lets the opponents play each other.

Sound: 112 recordings (all CC0) in 54 groups under synthesized bass and sparkle; surf rock by the shared band. Takes and their sources:
`assets/comix/sound/` (`QUELLEN.md`), packed into `assets/comix/baxhand.sound.js` by `python3 tools/sound-packer/pack-comix.py`
(numpy, ffmpeg; refuses anything without a source and a free licence). Listen to them one by one: `tools/sound-packer/hoeren-comix.html`.

## BAXDrive (`baxdrive.html`) — COMIX Edition, in development

Arcade racing for BAXHAND's four mutants: always four cars, four tracks, 1 to 5 laps. Needs WebGL 2;
works from `file://`. Open work: `docs/baxdrive-todo.md` (German).

- **Driving lesson:** alone on the road, six steps (steer, hop, slide, let go, crate, use). A step ends when it has been
  done; the control it is about lights up, and the moment to let go comes in slow motion. Offered first until it is done or a lap is driven.
- **One button:** the gas is always on. Tap to hop (over puddles). Hold it while steering and the car slides, a ring round
  it fills up: let go on green (0.86 to 1.2 s) for a **baxfire**, a big push; earlier or later a small one, after 1.6 s it bangs
  and the engine chokes. Steering the other way takes the slide through an S and keeps the pressure. Held from the 1 of the countdown: a hot start.
- **Crates:** moonshine (fast, hardly straight), leftovers (a puddle behind you), baxball (finds whoever is in front) and the hot
  potato (lands on the car ahead, 7 s of fuse; whoever has it is faster and hands it over by touching somebody, an arrow shows who is nearest). The further back, the better the contents.
- **Tracks:** chosen after the mutant, each with its own look, tune and best lap.

  | Track | What it is |
  | --- | --- |
  | The Dunes | the desert: a skeleton to drive through, two jumps |
  | Coal Hole | an old mine: timber, lamps, a hall with a water wheel; walls instead of sand |
  | Neon Nowhere | a city at night in the rain: right angles, signs, walls |
  | Low Tide | a dried-out sea: a giant loop, a 270 degree bend, then across through the ring; a freighter to drive through |

- **Levels:** on *rusty* the wheel helps and the car stays on the road, on *mean* a little, on *nuclear* not at all.

  | Mutant | Car | Good at |
  | --- | --- | --- |
  | Big Gertie | 99, The Dumpling | top speed, weight; slow to start |
  | Handsome Hank | 7, The Mirror | speed |
  | Lefty & Wright | 11, The Argument | bends |
  | Spitney | 18, The Puddle | pick-up; light |

Controls: A/D or left/right steer, hold Space (or `W`, `J`, up) to slide, tap to hop, `E` or Shift uses the crate, `S` or down
brakes, `P` pause, `M` mute. Touch: left thumb steers (down brakes), the whole right half slides and hops (the big button says what it wants next), the small
button uses the crate. Gamepads work too.

Files in load order: `00-core` helpers, `01-data` (drivers, items, levels, timing of the button, words), `02-track` (the four roads, the loop), `02b-props` (what stands beside them),
`03-race` (rules), `04-ai` (up to here all runs without a picture), `05-audio` (all synthesized), `06-cars`, `07-world`, `07b-places` (shapes of mine, city and sea), `08-gl` (renderer),
`09-comic` (figures, effects, sound words, readouts), `09b-lesson`, `10-main` (input, menus, cameras, loop). The mutants come from
`baxhand/06-mesh.js` and `baxhand/07-models.js`: change them there and both games change.
`node tools/collection-tests/baxdrive-balance.js [races] [track]` lets the opponents and three made-up people drive.

The loop: the rules know it as a straight piece of road 1000 m above the world, so driving, sliding and bumping work there as anywhere
else. `Road.world()` and `Road.turn()` wind it up for the eye (cars, camera, effects, map).

## NEON REGENT (`neonregent.html`) — in development

Top-down open-world game (working title) in the rainy neon city of HALOGEN, built on the look and tech of IRONCLAD.
Plan, world data and story live in `docs/neon-regent/` (`PLAN.md` is the entry point; progress log in §14).
**Status: MS0-MS2, the life of the city (MS4), enterable buildings (MS5), fists/pistol (MS7 start), wanted level + OD (MS6), the mandate system with the prologue and missions M00-M02 (MS8) and the full weapon set; music and touch pulled forward.**
- **Mandates (MS8):** a new game starts the prologue M00; later mandates arrive as MANDAT calls (jingle + pager) and wait at a magenta eye marker
  (`E`), or are requested at the MANDAT terminal on the terminal plaza. Each has a deadline (60/30/10 s warnings), a route line, a distance arrow and
  radar blip. **Failing a timed mandate triggers the execution sequence (beeps, discharge, slow motion, panel) and you wake up at the mandate start;
  the mandate has to be accepted again by hand.** Dying only costs the usual clinic fee. Tests: `tools/neonregent-test/missions.mjs`.
- **Weapons:** keys 1-7 / Q / wheel: fists, pistol, SMG, shotgun, flamethrower, rocket launcher (Act II), EMP grenade; limited ammo, dealer sells
  weapons, ammo and a vest; "?" power-up crates and red barrels (chain reaction). Tests: `tools/neonregent-test/weapons.mjs`.
- **City:** generated from the zone plan (three districts, gated bridges, leaning GTA-2 buildings, night lightmap, rain, radar, full map on `Tab`).
- **People:** the hero and ~50 pedestrians are animated rigs with legs, arms, hoods, caps, visors, backpacks, glowing soles and umbrellas.
  Pedestrians walk the pavements, wait at crossings, dodge or freeze when a car rushes at them, scream (recorded voices, one speaker per
  person), get run over (lethal or hurt, they groan and get up), drop wallets, panic as a crowd and comment on the world. Every citizen
  has a pulsing Treuechip dot. Traffic follows the lanes, picks exits at junctions and honks; `F` on a stopped car is a carjacking.
- **Buildings:** about 40 buildings are enterable (all services, story places and ~10 % of the rest, spread over all districts). Their doors glow
  warm. Walking in lifts the roof and shows the floor plan (rooms, doors, furniture, residents, shop keepers). `E` searches lockers, drawers,
  fridges, safes and tills and talks to residents; 29 collectable finds with their own jokes (list in the pause menu).
- **Wanted level:** crimes (hurting or killing pedestrians, shooting, carjacking, hurting the Ordnungsdienst, destroying OD cars or drones,
  explosions) add points; 6/25/60/110/180 points = level 1-5 (keys in the HUD, blinking while an officer sees you, `◈ VERBORGEN` when not).
  The OD sends foot patrols, patrol cars, interceptors, an assault van with troopers, drones and road blocks, finds you with a flow field
  and line of sight, arrests you on levels 1-2 (confiscated weapons, bail), shoots from level 2 and follows you into buildings.
  The level only decays while nobody sees you (8-30 s). Hide in a house, kill drones, or pay for a **Chip-Wäsche** (service `2`, `E` at the desk).
  Killing an officer drops his pistol. Busted or wasted: respawn at the OD station or clinic, 10 % of your credits gone.
- **Fighting:** without a weapon the hero boxes (jab, jab, hook; fire = left mouse button, `J`, or the touch fire button): pedestrians get knocked
  out and drop pocket money. A pistol (120 CR at the weapon dealer, `E` in his shop) adds shooting incl. drive-by; gunshots panic the crowd.
  `Q`/`1`/`2` switch weapons. The dodge is now a proper low roll (tumbling squash, afterimages, splash, recovery).
- **Vehicles:** ten retro-futuristic cyberpunk classes incl. light-cycle courier bike and hoverboards, arcade physics, drift, crashes, fire,
  chain explosions, parked cars (`F` breaks in), boost, horn.
- **Sound:** per-class engines, tyres, crashes, rain, per-district hum, footsteps, room atmospheres (bar bass leaks through the door), and
  five dystopian 80s synth tracks (`U` = next).
- **Touch:** floating twin sticks plus context buttons (incl. a "take" button); driving uses the direct mode (stick = heading).
Keyboard: `WASD` move/drive, mouse aim, `LMB`/`J` punch/shoot, `Q` weapon, `Shift` sprint/boost, `Space` roll/handbrake, `F` enter/exit/carjack, `E` search/talk, `H` horn, `Tab` map,
`U` next track, `P` pause, `M` mute. Gates are closed unless `?debug=1` or `?gates=open`.
Open `neonregent.html` directly (works from `file://`; no build step). `?debug=1`: `F8` spawn vehicle, `B` explosion, `V` scream, `N` run-over,
`Z` panic, `X` execution, `K` MANDAT. `?scene=<name>` (e.g. `cars`, `drive`, `hover`, `interior`) loads a deterministic test scene; hash `#nosim`,
`#nopeds`, `#novehicles`, `#norain`, `#nolightmap` switch passes off for measurements.
Tests (all headless): `smoke.mjs` (scenes, errors, timing), `walk.mjs` (zone plan, reachability), `vehicles.mjs` (physics, crashes, touch),
`peds.mjs` (population, run-over, panic, traffic flow, carjack), `interiors.mjs` (floor plans reachable, enter/exit, loot), `combat.mjs` (punches, KO, pistol, shop, roll, drive-by, touch fire), `police.mjs` (wanted levels, units, arrest, shots, drones, hiding, chip wash, pathing), `audio.mjs` (all sounds + tracks as WAV).

## Releasing

GitHub Pages lets browsers cache files for 10 minutes, so right after a
deploy a browser can combine the new `xfire.html` with old scripts. Every
local script and stylesheet therefore carries a `?v=` version. **Bump it on
every release**:

```
node tools/bump-version.mjs              # today's date + next letter
node tools/bump-version.mjs 20261230a    # or a given version
```

It writes one version into the `?v=` values of all pages, `XFIRE_VERSION`
(`xfire.html`) and `Forge.VERSION` (`shared/forge.js`). Bundles under `assets/`
keep their own stamps; change those only when the bundle changes. If startup
still fails, a boot guard reloads once and then shows the error on the loading
screen.

## Files

- `index.html` + `assets/collection/` — THE XFIRE COLLECTION launcher
- `shared/` — renderer, music, launcher picture, interface styles and helpers for the games
- `battle-fx.js` — XFire's battlefield on the shared renderer
- `underworks-fx.js` — UNDERWORKS' light and backdrops on the shared renderer
- `tools/collection-tests/` — checks of the launcher and the games (`node tools/collection-tests/run.mjs`),
  frame-cost and load-cost measurement
- `xfire.html` / `styles.css` — XFire UI shell, menus, HUD, sidebar
- `constants.js` — factions, unit/building stats, weapon tables, tech tree
- `spriteGenerator.js` — procedural isometric sprite factory (16-direction
  units with team colors, animated buildings, sidebar icons)
- `terrain.js` — terrain painter, water, props, rock-wall sprites
- `render.js` — battlefield renderer, particles and effects, overlays
- `assets/sprites/` — baked 3D sprite pack, one bundle per faction, IRONCLAD's vehicles, WARHEAD's turrets
- `tools/asset-baker/` — 3D models and the offline renderer for the pack
- `sfx.js` — sound design: baked SFX bank, spatial mix, radio voices, announcer
- `warhead.html` + `warhead/` — WARHEAD pinball (table, physics, rules, specials, display, art, 3D view)
- `longshot.html` + `longshot/` — LONGSHOT sniper (ballistics, city, bodies, mutants, vehicles, rules, crates and barrels, meshes, 3D view, readouts)
- `comix.html` + `assets/comix/` + `shared/comix.css` — start page and look of the COMIX Edition
- `baxhand.html` + `baxhand/` — BAXHAND tennis (data, ball flight, rules, opponents, sound, meshes, figures, 3D view, effects, comic lettering, menus)
- `baxdrive.html` + `baxdrive/` — BAXDrive racing (data, road, rules, opponents, sound, cars, world, 3D view, comic lettering, driving lesson, menus)
- `assets/comix/sound/` + `tools/sound-packer/pack-comix.py` — BAXHAND recordings, their sources and the packer
- `audio.js` — XFire's score, played by `shared/band.js`
- `game-engine.js` — simulation (fixed timestep), navigation, combat,
  economy, AI, input, HUD logic
