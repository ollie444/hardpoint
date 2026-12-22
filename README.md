# HARDPOINT

A simultaneous-turn mech arena brawler in pixel art. Two to six pilots plan their moves in secret, then every
order plays out at once on a hex arena that drops away ring by ring. Last mech standing takes the crowd.

Play solo against AI in the browser, online in public or private rooms of up to six (no game server needed), or
with friends as a Discord Activity.

## Run it

Needs Node 22 or newer.

```bash
npm install
```

```bash
npm run dev
```

This starts the game server on port 8787 and the Vite client on <http://localhost:5173>. **SOLO VS AI** runs
entirely in the browser. **PLAY ONLINE** lists the public rooms and opens or joins one (see Online rooms below).

Other scripts:

| Script | What it does |
| --- | --- |
| `npm test` | Rules, career, room and save tests (vitest) |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Client to `dist/`, server bundle to `dist-server/` |
| `npm start` | Production server: serves `dist/` and the WebSocket rooms on `$PORT` |
| `npm run build:static` | Browser-only build (no server) to `dist-static/`, for static hosting: solo, career and online rooms |
| `npm run sim -- 336 2 veteran cards prebuilt` | AI-vs-AI balance simulation: matches, pilots, difficulty, mode, and `prebuilt` to seat the prebuilt mechs |
| `npm run ailab -- match pro old` | The AI lab: two AI variants (`tools/ailab/variants.ts`) play mirror duels on every core, seeds paired with sides swapped, stopping once the result is clear. `gauntlet pro a,b,c` plays several; add `4` for brawls. Runs are logged to `docs/ai-lab/runs.jsonl` |

## How to play

There are three ways in: **CAREER** (solo, with saves), **SOLO VS AI** and online rooms (**PLAY ONLINE**, an
invite link, or the Discord Activity). Matches come in two modes; the host picks one in the lobby.

**Online rooms.** **PLAY ONLINE** shows every public room, with its code, what it is playing and how many people
are in it, and lets you open a **public room** (listed for anyone to join), a **private room** (joined only with its
code or invite link) or **join by code**. A room holds up to **6 people**; the host can fill empty seats with AI
pilots, switch the room between public and private in the lobby, and copy an invite link (`?room=CODE`). Someone who
joins mid-match watches and takes a seat when the match ends. If a pilot drops, the AI flies their mech until they
come back to the same seat.

Online rooms need no game server: the room runs in the host's browser and the other players connect straight to
it over WebRTC. PeerJS's free public service introduces the browsers to each other (and relays the traffic when two
networks can't connect directly), and the public room list is kept by one of the open copies of the game, handing
over to another if that one closes. So the host should keep their tab open: when the host leaves, the room closes.

- **Cards** (default): every pilot brings a mech and a **deck** of 20 cards at most and 8 at least. In a career the
  minimum rises with each league: 8 in the Pit, then 10, 12 and 14. A deck holds up to 3 copies of a card, 4 of a stock card and 1 of a Tier 3 card.
  You start with a hand of 4 and have **2 actions** a round. Most cards take 1; a 2-action card takes both actions of
  one round. Some frames get a third action (Peregrine, Shogun, and Kiln at half Structure). Cards you don't play
  **stay in your hand**. At the end of each round you draw 1 card; a hand played out stays empty until then.
  **RECALIBRATE** refills your hand: an order that takes **both** actions (so not in a round where a charge or an
  Instant holds one). At the end of the round it repairs 1 Structure, discards the cards you marked and draws back up
  to your hand limit, instead of the usual draw of 1. Any card can be flipped (right-click, or a long press on a touch
  screen) and played as **LURCH**: 1 AP, move 1 plate, **SLOW** (after the Strike step, so it can't dodge a strike).
  Each pilot sees the **top card of their own deck**, face up on the draw pile. Your hand is secret but its size is
  public; your deck list, discard pile and every card you have played are public.
- **Experimental settings**: in a card-mode lobby the host's EXPERIMENTAL button opens the card rules of that match,
  each a button that steps through its choices (the first is standard):
  - EMPTY HAND: NOTHING (standard: an empty hand waits for the round's draw), REFILL (draw back up to full at round
    end), or DRAW 1 (whenever your hand runs out, even mid-turn, you draw your top card at once; the cards that
    emptied it are set and can't be taken back).
  - ROUND DRAW: 1 (standard) or 0 cards for everyone at the end of each round.
  - RECAL: 2 ACTIONS (the standard RECALIBRATE above), SLOT 1 NOW (takes your first free action and discards and
    draws up at once, so it can't be taken back; once a round), or 1 ACTION (either slot; discards and draws up at
    round end). Neither of the last two repairs.
  - LURCH: ON (standard) or OFF.
  - NEXT CARD: SHOWN (standard) or HIDDEN.

  Other pilots see what changed under the lobby's buttons.
- **Classic**: no decks and no kit. Dash, Swipe, Missile and Brace are available every round from a panel of
  buttons, but the missile fires only once per round.

When everyone has locked in (or the timer runs out), the orders are revealed and play out action by action. Single
player has no turn timer; an online host can set one (15 to 60 seconds) or turn it off, and the host can start
once every other pilot in the lobby has readied up (opening the hangar takes your ready back). Each action runs in
order: DEFEND cards go up, **FAST** attacks, moves (**PRIORITY** ones first), **PRIORITY** attacks, other attacks,
**SLOW** moves and attacks, then every PUSH and PULL. Damage reductions don't stack; damage that "can't be reduced"
ignores them, but not blocks.

**Mechs.** A mech is a frame plus modules. There are 26 frames in four tiers, plus the career's own: the stock Journeyman, 9 entry
frames (600 CR, walk-in), 8 line frames (1,400 CR, Customer) and 8 flagships (3,500 CR, Partner; Energy 5, 6
hardpoints and a built-in part). Each has Structure, an energy budget, hardpoints and a trait. There are 57 modules
from 9 makers, and every frame comes with its maker's module built in, for free (Circuit's adds a GENERIC
hardpoint that fits anything; no other frame has one). Each module fits one kind of hardpoint, costs energy and
adds cards to what your deck may hold, or gives a passive. Every module has a **tier** that sets its price
and the standing it needs: Tier 1 (200 CR, walk-in), Tier 2 (600 CR, Customer) and Tier 3 (1,500 CR, Partner; a
signature card, 2 copies in a deck). Energy is set per module. A module goes to Mk II for its price again and
1 more energy (Customer standing with its maker; Circuit parts need none): hit UP on a fitted part to see the
card before and after. A frame goes to Mk II once (+1 energy); there is no Mk III.

**The Revenant.** Every career is flown in one mech, the Revenant, and no other can be bought. It starts with the
Journeyman's numbers (Structure 4, energy 2, five hardpoints), but its trait, LIMITLESS, lets you raise its energy or
its Structure any number of times and add up to four hardpoints, one each of LEGS, ARM, BACK and GENERIC (500, 1,000,
1,500 and 2,000 CR). Energy costs 200 CR and 75 more each time, Structure 300 CR and 200 more each time; buying one
doesn't raise the other's price. It is not offered in a Standard lobby.

**Lobbies.** In a **Standard** lobby each pilot picks one of 9 prebuilt mechs, any other frame in stock trim (no modules,
the stock deck) or STOCK, a Journeyman with a missile pod and jump jets. Everyone starts in Standard Issue: a
Contender Mk II with a missile pod, jump jets, an arm blade and extra plating (STOCK if the cost cap is under its price). Prebuilts fly decks tuned around their parts. In an **Open Garage** lobby each pilot can bring a mech from
their career instead; the host sets a tier cap (stock, tier 1, tier 2 or any; it caps frames and parts alike)
and an energy cap, and the server checks every mech against the catalogue and the caps. The host also picks the venue from a picker with a page per league and a map of each.

**Venues.** There are 34: 31 fixed layouts and 3 that are new every match. Each is built for the size of arena it's
fought in, so a duel on 19 plates gets the same idea as a six-pilot brawl on 61, scaled to fit.

| League | Venues |
| --- | --- |
| Pit | The Pit, The Spire, The Tripod, Potholes, Scrap Heap, Double Tap, The Lanes |
| Regional | Pillar Hall, The Causeway, The Colonnade, The Hourglass, The Spokes, Rubble Field, The Tollbooth, Stepping Stones |
| National | Broken Ring, The Gate, The Eye, The Pinwheel, The Fault Line, Archipelago, Bastions, The Lattice, The Sawblade, Switchback |
| Crucible | The Crucible, The Maw, The Citadel, Shatterpoint, The Throne, The Gauntlet |
| New every match | The Scrapyard (random pillars), Sinkhole Roulette (random holes), Chaos Deck (all three) |

Every layout is checked at every size: pilots start on free plates at least 2 apart with room to move, every plate
you can stand on joins up, the last 7 plates keep at most 2 walls or holes, and no more than 45% of the deck is taken.
A random venue rolls again until it passes. The career's fight board draws the fixed venues of its league and every
earlier one.

The stock deck every pilot starts with is Step ×3, Jab ×2, Potshot ×2 and Defend ×1:

| Card | Effect |
| --- | --- |
| STEP | Move 1 tile. Moves resolve before attacks, so it dodges. |
| JAB | Hit a tile: 2 damage, PUSH 1. |
| POTSHOT | Hit up to 2 tiles, each exactly 2 away: 1 damage. |
| DEFEND | Take 1 less damage from each hit this action (you can still be pushed). |

The first parts you buy are cheap Circuit modules (1 energy each): **Jump Jets** (DASH, 1–2 tiles in a line),
**Arm Blade** (SWIPE, 3 tiles in an arc for 2), **Missile Pod** (ROCKETS, 2 tiles at range 2 for 2 each) and
**Bracing Struts** (FORTIFY, 2 less damage per hit and you can't be moved).

**Hagane Blade Works** is the duellists' maker. Its Kata Servos, built into every Hagane frame, keep a DEFEND card up
until the round ends (unless damage gets through, you move or you play another). KATANA deals 3 that can't be
reduced; PARRY turns melee aside and hits back for 2; ISSEN hits 4 down a line while you're untouched this
round, or right after PARRY or IRON STANCE has stopped a hit.

- Running into another mech deals 1 damage to both and neither moves.
- A shove off the edge or into a hole is an instant **ring-out**. In round 1 the rails are up: a shove stops at the
  edge, so nobody goes out before they've had a round to move.
- Pilots start in one of several evenly spaced seatings, drawn afresh each match. The career's scouting map shows
  the one that fight will use.
- The arena is radius 2 (19 plates) for a duel, radius 3 (37 plates) for 3 or 4 pilots and radius 4 (61 plates)
  for 5 or 6. In a radius 5 arena the outer ring would glow red at the end of round 1 and drop at the end of round 2,
  then one more ring each round; each ring short of 5 starts the cull a round later. The last ring to go drops in two halves over two rounds (its corners, then its sides), and the arena
  never shrinks below 7 plates. The line under the round number counts down to the next drop.
- If nobody is left standing alone by the end of round 15, the most Structure wins.
- **Self Destruct** is always on offer, card or no card: the small skull right of RECALIBRATE, under a guard you flip
  up first (click it again to flip it back down), and behind a warning.
  It takes both actions, destroys your mech whatever would save it, and deals 1 and a shove to every adjacent mech.
  Take the last rival with you and the match is a draw. The AI never does it.
- **Hype** is the crowd's score, shown next to each pilot. A card that lands on a rival is worth 10. If the rival had
  moved off the plate it started the round on, you read its move: 25 instead. A knockout is worth 40, or 50 for a
  ring-out, to everyone who last got to that rival. The results screen adds it up and names the crowd's favourite.
  The HYPE meter up top is the crowd's mood: it climbs with the hits and knockouts of each round as it plays and
  settles a notch at the start of the next, not with the clock.
- The board is 3D by default: drag to pan, wheel or pinch to zoom, right-drag or two fingers (or Q/E, or the arrow buttons) to
  turn up to 15 degrees, after which the camera springs back. R recentres; V (or the 3D button) switches to the
  flat pixel board.
- Every knockout gets a quick slow-motion action replay of just the action that did it (the shot, the shove, the
  crash), called in by the announcer, with the interface cleared away. The match ends with a highlights reel of
  its knockouts and biggest hits. LAST TURN plays the round before again, and LOG lists who did what to whom. SKIP
  (or `Esc`) ends any replay, and a hold anywhere (or Space) plays it at double speed. Once only AIs are left
  fighting, SKIP TO THE RESULT ends the match. The settings panel (the speaker, top right) sets how fast rounds play
  out and which action replays run.
- While you aim, the board shows where a push would send its target: a plate, a crash, or a ring-out.
- Leave the game alone for 20 seconds and the broadcast switches to its roaming cameras; the interface stays up,
  and any tap or key brings the camera back (and still does what it says). The camera button by the board turns
  this off (saved per browser). H, or the eye button, hides the interface for a clean view of the board.
- Behind the menus, an AI match plays out in silence under the roaming cameras: a random venue and random
  prebuilts each time, and a new match when one ends.

**Career.** Sign with the Crucible Circuit in the Revenant and work up four leagues. Each league has a
fight board of duels, brawls, maker contracts, grudge matches with named rivals and a title bout. Each fight is
marked SOFT, EVEN or TOUGH by your chance of winning it (65% and up, in between, under 40%), and pays more the tougher
it is and the more rivals it has. The board
always has a soft one and a tough one when it can. Fights pay
credits and fame, and the crowd adds up to 60% of what you were paid for your hype (1% for every 5 points,
win or lose; a flawless win or a comeback with a knockout of your own adds 50 points). The board also keeps one fight from the league below: its pay, half its fame, and it never
takes you to the title bout. A fight in a damaged mech asks first: repair and fight, or fight damaged. The hub opens on the fight board, the workshop, the makers and your record. The workshop is
the hangar and the shop on one screen: drag a part from the shop (or your spares) onto the mech to try it on,
and its cards join your deck at once; parts sit on a receipt until you pay for them, and leaving the workshop
asks you to pay or hand them back. The deck sits under the hardpoints: each card and its count, a warning when
the deck breaks a rule or a fitted part's card isn't in it yet, and EDIT DECK to swap cards in and out. Earn standing with the makers (and a sponsor), repair damage, and take
salvage after wins. A fight saves at the start of every round, so
you can quit and carry on later. Three save slots; saves export and import as a code. Outside Discord, saves
live in the browser; in the Discord Activity they live on the game server, tied to your Discord account.

### Controls

**Cards.** Your hand sits along the bottom of the screen, with the draw pile on the left, the discard pile on the right
and your two order slots beside it. Hover a card to lift it and read its full rules.

- Drag a card onto a glowing plate, or click the card and then the plate. A curved arrow shows where it will go.
- Defend and Brace need no plate: drag one up out of your hand, or click it and then click above your hand.
- Right-click or `Esc` puts a held card back. Click a card in a slot to take it back.
- With LURCH on (the default), right-click a card in your hand (or press `F` over it, or hold it on a
  touch screen) to flip it to LURCH; again to flip it back. Play it like any move card.
- RECALIBRATE (the button or `C`) fills both slots: your planned cards go back to your hand and each card gets an X
  tab. Click cards (or press their number) to mark them to discard. Nothing happens until the round ends: at the next
  deal the marked cards go to the discard pile, then the new ones fly in edged in blue. `C`, `Esc`, CANCEL RECAL or a
  click on either slot takes it back with your plan intact.
- `1`–`4` pick up a card (Defend and Brace play at once), `F` flips a card, `C` orders RECALIBRATE, `Backspace` takes back the last card, `Enter` locks in.

**Classic.** Pick a move in the right-hand panel (`1`–`4`), tap a glowing plate, then `Enter` to lock in. `Tab`
switches slot and `Backspace` clears it.

**Pilot info.** Click any mech, or its row in the pilot list, for its info panel: Structure, frame, modules and
passives, its whole deck list, hand, draw and discard sizes, and every card it has played this
match. Hover the frame, a module or a card for its full rules. `←`/`→` step through the pilots; `Esc` or a click
outside closes it.

## Deploy

### Free browser hosting

**GitHub Pages (free, always on):** in the repo open **Settings → Pages** and set **Source** to **GitHub
Actions**. The Pages workflow then publishes the game to `https://<owner>.github.io/hardpoint/` on every push
(re-run it from the Actions tab the first time). That copy is the whole browser game: solo, career (saves in the
player's browser) and online rooms, which run peer to peer and need no server.

The same site carries **Outnumbered**, a separate co-op roguelike, at `outnumbered.html`. Its **Copy invite link** button
brings friends straight into a party. See [docs/OUTNUMBERED.md](docs/OUTNUMBERED.md).

To use your own signalling server instead of PeerJS's free one (`npx peerjs --port 9000`, from the `peer`
package), build with `VITE_PEER_HOST`, and if needed `VITE_PEER_PORT`, `VITE_PEER_PATH`, `VITE_PEER_SECURE=0` and
`VITE_PEER_KEY`.

### Discord Activity

Discord Activities need a small game server (Discord doesn't allow the browser-to-browser rooms). The free route is
Cloudflare Workers: `wrangler.jsonc` and `src/worker/` run the server there, and Cloudflare deploys it from GitHub on
every push. Step by step: [docs/DISCORD_SETUP.md](docs/DISCORD_SETUP.md).

### Paid hosting

The server is only needed for Discord. It is one Node process: it serves the built client, the Discord token
exchange, the WebSocket rooms of the Discord Activity and the career saves of Discord players. (Outside Discord,
its copy of the game uses the same peer-to-peer online rooms as the Pages copy.) Those saves are files under `DATA_DIR` (default `./data`), one per save slot,
so give it persistent storage.

- **Fly.io:** `fly launch --copy-config` then `fly deploy` (see `fly.toml`, which mounts a volume at `/data`).
- **Any Docker host:** `docker build -t hardpoint .` and run it with `PORT` set and a volume mounted at `/data`.

To host the Discord Activity on Fly.io instead of Cloudflare, see the paid alternative in [docs/DISCORD_SETUP.md](docs/DISCORD_SETUP.md).

## Project layout

```
src/engine    rules: hex maths, cards and keywords, frames, modules and builds, venues, the resolver (pure, deterministic, tested)
src/ai        AI pilots: plan search scored with the real resolver
src/career    career mode rules: leagues, shop and cart, hangar, fight board, rivals, rewards, saves (pure, tested)
src/net       protocol, message framing and the authoritative Room (used by the server, online hosts, solo play and career fights)
src/server    Node HTTP + WebSocket server, Discord OAuth exchange, career saves for Discord players
src/worker    the same game server for Cloudflare Workers (Durable Objects for rooms and saves)
src/client    canvas renderer, career screens, procedural mech art, juice (shake, hitstop, impact frames), UI, audio (samples layered
              on WebAudio synth)
src/vendor    vendored pixelfx effects (MIT)
tools         balance sim, sprite preview, Playwright scripts
```

New cards go in `src/engine/carddefs.ts` (definition and targeting) and `src/engine/resolve.ts` (effects); frames,
modules and prebuilt mechs are data in `src/engine/catalogue.ts`.

## Licence

Code is MIT (see `LICENSE`). Third-party credits are in `NOTICE.md`; the CC0 sound effects in `public/audio/` are
credited in `public/audio/CREDITS.md`. The music in `public/music/` is not MIT: all rights reserved (see
`public/music/CREDITS.md`).
