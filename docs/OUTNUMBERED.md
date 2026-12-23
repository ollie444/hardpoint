# OUTNUMBERED

A co-op roguelike for one to four. A handful of heroes against armies of hundreds. Page: `/outnumbered.html`, code:
`src/client/outnumbered/`, drawn on the pixel art stage in `src/client/pixel3d/`.

## What it is about

1. **Blow up crowds.** Hundreds on the field, dozens in the air.
2. **Prime, then detonate.** Skills leave conditions; other elements set them off. 11 rows by 8 elements, 88 combos.
   In co-op one player primes what another detonates: a **Link**, half as strong again.
3. **Skill shows.** Big attacks are marked on the ground first. Rolling through one at the last moment is a perfect
   dodge. The **Fury** meter rewards variety, big kills and links, and falls when you are hurt.

## A run

Three acts of six stops and a boss: battle, choose a road, battle. A battle lasts half a minute to a minute and a half.
After each, everyone picks one of three **boons** (85 of them, and 170 upgrades to spells). Champions and bosses give **relics** (21). Gold is spent
at the **market**. A run has one second chance: when everyone is down, they get up again once.

| Act | Land | Host | Boss |
|---|---|---|---|
| 1 | Greenwood | Goblins | Warchief |
| 2 | The Barrows (skeletons) or the King's Road (soldiers), by the seed | | The Lich or the Stone Titan |
| 3 | The Burning Gate | Demons | The Demon Prince |

Battles: **rout** (kill so many), **totems** (break what calls them), **stand** (hold a beacon), **warlord** (kill the
champion), **caravan** (stop the wagons). Other stops: **champions**, **shrine** (a bargain, one of seven), **market**,
**camp**. Some battles have a twist: powder kegs about, half as many again, gilded goblins, thin air, lightning, rain.

**Three places for spells:** everyone starts with one spell, their own element's, on the left mouse button. After the
first battle they choose a second, after the fourth a third, and where each goes: left mouse, right mouse or E. Any of the 40 can turn up,
those of the hero's own element seven times as often, and their own are a quarter stronger. A new spell put where another is takes over its
upgrades. One spell that is always ready has to be kept. Until a hero has a way to get about, one of the spells offered always is one.

**Upgrades** belong to a spell: damage, reach, how fast it primes, how hard it detonates, how soon it is ready, and how far it carries
its hero.
Spells start well below what they used to be, and priming builds up: a weak spell needs a few blows to leave its mark.

**Autocast:** 1, 2, 3 and 4 (or a click on the spell, or the D-pad) set a spell or the ultimate to cast itself at the best
crowd within reach. It is remembered.

**To dodge:** salvos come at a hero all through a battle, closer together the deeper in and the more heroes there are:
goblins' stones, soldiers' lanes of arrows, skeletons' rings of bone, demons' stars of fire (`barrage.ts`). There is a
way out of every one, and an "!" stands over whoever is about to be hit.

**Great enemies** walk on from the fourth stop, more of them the deeper in. Each asks something of a party:

| Name | What it asks |
|---|---|
| Ironhide | Only combos get through its plates, Links most of all, until they come off |
| Bastion | Nothing gets through the shield in front: somebody has to get behind it |
| Gravebound (two) | Each raises the other, so both have to go down together |
| Warden | Chains a hero and drags them in; the others hurt it to free them |

Alone they give way more, and the longer one has been fought the less its trick protects it, so none can hold up a
battle for ever.

**Seeing it all:** every enemy on their feet stands on a red circle, and circles that touch run together; the dead, those in the air and those raised to fight for a hero have none. The lines round danger are drawn over the circles. The ground of each land is quieter and darker than the armies on it. *Effects* in the settings is "Clear" by default. Fire, wind and cloud thin out near heroes, and wider while
something is about to land on you; combos raise no more than a few beams at once.

**Between runs:** nine **keepsakes**, each earned by doing something, one of which can be taken along; five levels of
**threat**, each opened by winning at the one before; the combo book, which fills as combos are seen. All of it is kept
in the browser, as is a run played alone: it can be left at any time and picked up from the start of the stop.

## Heroes

Everyone starts with the "Hold" of their element. The rest of their element is what they are likeliest to find.

| Hero | Element | Hold | Quick | Heavy | R (ultimate) | Gift |
|---|---|---|---|---|---|---|
| Bao | Earth | Pellet Spray | Stomp | Mud Wave | Wake the Mountain: a stone titan of your own | Less hurt while casting |
| Cinder | Fire | Flamethrower | Flame Pillar | Fireball | Starfall: meteors | The burning pass it on when they die |
| Nerin | Water | Water Gun | Rainstorm | Tidal Wave | Maelstrom: drags all in, then erupts | Killing the Wet heals |
| Volta | Lightning | Zap | Thunderbolt | Ball Lightning | Tempest: bolts everywhere | Combos hurry cooldowns |
| Wren | Air | Blow | Whirlwind | Lift | Eye of the Storm: all in orbit, then hurled | Two rolls in a row |
| Brakka | Steel | Cleave | Leap | Bull Rush | Giant: grows huge | Kills quicken her swings |
| Oriel | Light | Sunbeam | Judgement | Sanctuary | Dawn: heals, revives, burns | Heals those near |
| Morrow | Shadow | Soul Siphon | Grave Hands | Hex | Army of the Dead | Some of the slain rise for him |

### Getting about

Two spells of every element take the hero somewhere, and prime or detonate on the way:

| Element | | |
|---|---|---|
| Earth | **Rolling Stone**: a boulder, steered, that bowls them over | **Burrow**: underground, then up through them |
| Fire | **Comet**: a dash that leaves the ground burning | **Rocket Jump**: a blast underfoot, a flight, and another |
| Water | **Surf**: a wave to steer, casting from the top of it | **Frost Skates**: far faster for a while, freezing the ground behind |
| Lightning | **Flash Step**: a blink, and a bolt through all on the way | **Ricochet**: from one to the next, up to six |
| Air | **Vault**: back out of trouble, blowing away what was in front | **Take Wing**: over their heads, casting |
| Steel | **Grapnel**: drags in all about a spot, and the hero after them | **Blade Dance**: spinning at a run |
| Light | **Sunfall**: up out of sight and down as a pillar of light, healing friends | **Mirror Image**: a blink that leaves a double for them to chase, until it bursts |
| Shadow | **Wraith Walk**: untouchable and fast, cursing all passed through | **Nether Door**: a step ahead; cast again to be pulled back through everyone between |

Nothing touches a hero on most of them. Setting out from a mark on the ground just as it lands is a perfect dodge, as
with a roll. A hero's **trip** (`hero.ts`) is the travelling; `going.ts` is what it does to everyone else.

## Co-op

Every page runs the whole fight. Nobody waits for the network to swing.

- **Your hero is yours:** its place, health and hits are decided on your page. Others see it a moment later and play
  the same skills from the same build.
- **Kills belong to whoever dealt them.** Blows by another player's hero can throw an enemy but not kill it; the death
  comes from their page while the body is still in the air.
- **Bosses and elites** keep a separate tally of damage per player, so everybody adds up to the same health.
- **The host** decides who arrives, objectives and what bosses do, and sends round where everyone stands. If the host
  leaves, the next player carries the same battle on, since every page has it all.
- All of it goes over a link that only has to deliver each player's latest state (`net/link.ts`): an artifact's room,
  peer connections, or another tab. The host tells anyone who falls out of step where the party is. Anything that must arrive is repeated until it is acknowledged.
- Also on one screen with gamepads, and with allies played by the computer.

## Balance

Numbers were set by letting the computer play whole runs, well and clumsily (`Bot`'s `wits`). In the page's console,
`__game.auto(0.75)` plays the heroes at this page, `__game.auto(0.3)` plays like someone new, and `__game.auto(null)`
gives them back. What was aimed for: the first few battles are safe, a hero alone usually falls in the second act or
the third, and a party of four wins with some falls, and only just at the higher levels of threat.

- Every enemy's health, numbers and harm grow with depth, act and the size of the party (`battle.ts`), as do salvos.
- Bosses give way a little less to whoever has been hitting hardest and a little more to whoever has not (`boss.ts`), so
  that no hero is a poor choice against them.
- Gold in one battle is worth less the more of it there has been, so farming does not pay.

## The code

| File | What it holds |
|---|---|
| `game.ts` | The world, and a step of everything in it |
| `fighter.ts`, `hero.ts`, `elements/` | A hero in play, and what each element does |
| `going.ts` | The two spells of each element that carry the hero somewhere |
| `spells.ts` | The 40 spells, how they are found, and what upgrades each can have |
| `barrage.ts`, `foes/greats.ts` | Salvos, and the great enemies |
| `combos.ts`, `reactions*.ts` | The 88 combos |
| `horde.ts`, `foes/` | The crowd: 21 kinds of soldier, their champions, and the things they bring |
| `boss.ts`, `warlords.ts`, `titan.ts` | The four bosses |
| `battle.ts`, `run.ts`, `build.ts`, `deals.ts` | Battles, the road, boons and relics, bargains |
| `session.ts`, `net/` | Who is playing and from where; everything that goes between pages |
| `hud.ts`, `screens.ts`, `icons.ts`, `sound.ts` | What is seen and heard. Sounds and music are made in code |

## Playing online

On the website the page is `outnumbered.html` (for example `https://<owner>.github.io/hardpoint/outnumbered.html`), and
there is no server to run. **Play with friends → Start a party → Copy invite link**; whoever opens the link is asked
for a name once and is then in the party, even in the middle of a run (they get a hero at the next stop). While a party
is on, the page's address is the invitation, so reloading comes back to it.

- PeerJS's free service introduces the browsers (`VITE_PEER_HOST` and friends name another, as for HARDPOINT), and then
  they talk to each other (`net/mesh.ts`). Everyone is joined to everyone, so the party goes on whoever leaves; another
  page takes over the code, even if the one that had it vanished without a word. Two who cannot reach each other hear each other through a third.
- Inside a claude.ai page, where browsers may not connect directly, the page's own room is used and friends type the code.
- For trying it alone, open `/outnumbered.html?tabs` in two tabs and join with the code.
