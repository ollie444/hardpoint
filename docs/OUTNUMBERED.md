# OUTNUMBERED

A co-op roguelike for one to four. A handful of heroes against armies of hundreds. Page: `/outnumbered.html`, code:
`src/client/outnumbered/`, drawn on the pixel art stage in `src/client/pixel3d/`.

## What it is about

1. **Blow up crowds.** Hundreds on the field, dozens in the air.
2. **One weapon, and what comes of it.** A hero has one primary and one way to get about, and never gets another button.
   Everything else is set off by hitting things: "when you deal earth damage, 7% to cast Tidal Wave there".
3. **Prime, then detonate.** Elements leave conditions; other elements set them off. 11 rows by 8 elements, 88 combos.
   In co-op one player primes what another detonates: a **Link**, half as strong again.
4. **Skill shows.** Big attacks are marked on the ground first. Rolling through one at the last moment is a perfect
   dodge. The **Fury** meter rewards variety, big kills and links, and falls when you are hurt.

## A run

Three acts of six stops and a boss: battle, choose a road, battle. A battle lasts half a minute to a minute and a half.
After each there are two things to choose, each one of three. Gold is spent at the **market**. A run has one second
chance: when everyone is down, they get up again once.

| Act | Land | Host | Boss |
|---|---|---|---|
| 1 | Greenwood | Goblins | Gorrog the Warchief, or Oldroot |
| 2 | The Barrows (skeletons) or the King's Road (soldiers), by the seed | | Barrows: Vesh the Lich, or Mother Knell. Road: Old Fell the Stone Titan, or the Bastion |
| 3 | The Burning Gate | Demons | Azhrak the Demon Prince, or Ixara of the Black Sun |

Battles: **rout** (kill so many), **totems** (break what calls them), **stand** (hold a beacon), **warlord** (kill the
miniboss that leads them), **caravan** (stop the wagons). Other stops: **champions** (a miniboss and a champion), **shrine** (a bargain, one of seven), **market**,
**camp**. Some battles have a twist: powder kegs about, half as many again, gilded goblins, thin air, lightning, rain.

**What is chosen when** (`PRIZED` in `session.ts`):

| Kind | What is in it | When |
|---|---|---|
| Great | An infusion for a weapon that has none; after that a chain, something that changes the primary, and one more | After stops 1 and 4 of act 1, 1 of act 2, 4 of act 3, every boss, and wherever the road shows a star |
| Chain | Three chains | After stop 2 of act 1, 4 of act 2, 1 of act 3, and every boss |
| Small | Damage, reach, speed, priming, detonating, a chain's odds, health, pace | After every battle, as the second of the two |
| Relic | One of 24, which change the rules | Champions and bosses |

**Autocast:** 1, 2 and 3 (or a click on the tile, or the D-pad) set the primary, the way about or the ultimate to use itself at the best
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

**Minibosses:** each land has six, and one waits at every *warlord* and *champions* stop. Which one, and which of the two
bosses ends each act, follows from the run's seed (`cast` in `beasts/index.ts`), on dice of its own, so the road itself is
unchanged. None comes back in an act until all six have been seen. They have about a third of a boss's health, less early
in an act, and hit a fifth softer.

| Land | Minibosses |
|---|---|
| Greenwood | Grubnash and Tusker, the Battering Boar; Mama Bogbelly, the Cauldron Toad; The Stilt King, Highest of the Goblins; Boomwick, the Living Powder Keg; Hivefather, the Honey Bear; Bramblehide, the Rolling Thicket |
| Barrows | Gravedigger Moll; The Pallbearers; Old Threefold, Hound of the Barrows; Sister Sorrow; Carrion Tom, the Scythe-Winged; The Candle Abbot |
| King's Road | Captain Bulwark; Dame Portcullis; Motley, the Stringed Fool; Old Ironlegs; Sovereign, the King's Griffon; The Toll Collector |
| Burning Gate | Skorr, the Anvil; Cinderjaw; Ash and Ember; The Lidless; Choirmaster Vex; Scorchwing |

**Models:** on the title screen, a viewer for every boss, miniboss, enemy, hero and wall, with each of their animations
(`viewer.ts`).

**Seeing it all:** every enemy on their feet stands on a red circle, and circles that touch run together; the dead, those in the air and those raised to fight for a hero have none. The lines round danger are drawn over the circles. The ground of each land is quieter and darker than the armies on it. *Effects* in the settings is "Clear" by default. Fire, wind and cloud thin out near heroes, and wider while
something is about to land on you; combos raise no more than a few beams at once.

**Between runs:** other **primaries and ways to get about** for each hero, each learned by doing something as them (29 of them);
nine **keepsakes**, one of which can be taken along; five levels of
**threat**, each opened by winning at the one before; the combo book, which fills as combos are seen. All of it is kept
in the browser, as is a run played alone: it can be left at any time and picked up from the start of the stop.

## Chains

A chain is something that sets it off, and a spell (`chains.ts`). Its id says both: `deal.earth>water.second`.

| Set off by | Chance | Goes by the blow? |
|---|---|---|
| Dealing an element | 4.5 to 22%, less for the greater spells | Yes |
| Any hit; hitting the large or a boss; a keen blow | 0.6, 2.6 and 3.4 times that | Yes |
| A kill; any combo | About 0.4 times that | No |
| One combo by name ("when you set off Magma") | 50 to 100%, then a second or so of rest | No |
| Rolling, a perfect dodge, being hurt | Always; the first and last rest a little over a second | No |

**Coefficients.** Every blow has one, and the chance is multiplied by it: 0.13 for a grain of salt, 0.36 for a shuriken,
1 for a boar spear. Whatever is poured out has so much a second for each it touches. What chains cast has less than what
heroes do (`PROC` in `spells.ts`) but sets off chains just the same, by its own element. Taking a chain again adds half
its chance.

**Loops** are allowed. There is no limit on how deep a chain goes, only on how much is cast in one step (`AT_ONCE`) and
how much may wait (`WAITING`), for the frame rate's sake. What keeps them rare is the numbers: each spell gives back
less than one more, on average, until a build is made for it. Late builds cast three to fifteen a second, with runs
of 30 to a few hundred.

**What is offered fits the hero.** A chain that waits for earth is only offered to somebody who deals earth, by weapon,
by way about or by another chain (`Build.deals`, `Build.reach`), and what the weapon deals comes up most.

**Infusions** turn a steel weapon's blows into an element's: damage, condition, combos and chains. A second one takes
turns with the first.

## Heroes

| Hero | | Starts with | Can learn | R (ultimate) | Gift |
|---|---|---|---|---|---|
| Ren | Samurai | Katana | Two Heavens, Quickdraw | Ten Thousand Petals: everyone near is cut, again and again | After a perfect dodge, blows count twice towards chains |
| Tarn | Archer | Longbow | Hunter's Volley, Boar Spear | Black Rain: arrows that follow the pointer | Arrows do more the further they fly |
| Jin | Ninja | Shuriken | Kunai Fan, Chain Sickle | Six of Him: five shadows that throw what you throw | Two rolls, and one blow in ten is keen |
| Goro | Sumo | Hundred Hands | Great Stomp, Salt Throw | The Mountain Bows: four stomps, each bigger | Takes less, and those thrown bowl others over |
| Brakka | Viking | Cleave | Throwing Axe, Earthshaker | Giant: grows huge | Kills quicken every blow |
| Bao | Earth monk | Pellet Spray | Stone Fists | Wake the Mountain: a stone titan of your own | Less hurt while attacking |
| Cinder | Fire mage | Flamethrower | Firebolts | Starfall: meteors | The burning pass it on when they die |
| Nerin | Tide priest | Water Gun | Trident | Maelstrom: drags all in, then erupts | Killing the Wet heals |
| Volta | Storm mage | Zap | Spark Discs | Tempest: bolts everywhere | Chains a third likelier |
| Wren | Wind walker | Blow | War Fan | Eye of the Storm: all in orbit, then hurled | Two rolls in a row |
| Oriel | Sun priest | Sunbeam | Morning Star | Dawn: heals, revives, burns | Heals those near |
| Morrow | Necromancer | Soul Siphon | Scythe | Army of the Dead | Some of the slain rise |

A weapon (`armoury.ts`) is a shape (thrown, swung, or brought down) and numbers, and `arms.ts` does the rest, so every
upgrade for a shape works for every weapon of it: more of them, leaping on, coming back, bursting, a blade of wind off
every swing, the ground shaking twice. What is poured out has upgrades of its own, such as Scattershot, which sprays
three times as wide.

### Getting about

Everyone starts with one of these and can learn another. They prime or detonate on the way:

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
  the same skills from the same build. Chains are rolled only on your page, and what they cast is told to the others.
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
gives them back. What was aimed for: the first few battles are safe, a hero alone who chooses at random wins about half
the time, and a party of four wins with some falls, and only just at the higher levels of threat.

- Every enemy's health, numbers and harm grow with depth, act and the size of the party (`battle.ts`), as do salvos.
- Bosses give way a little less to whoever has been hitting hardest and a little more to whoever has not (`boss.ts`), so
  that no hero is a poor choice against them.
- Gold in one battle is worth less the more of it there has been, so farming does not pay.

## The code

| File | What it holds |
|---|---|
| `game.ts` | The world, and a step of everything in it |
| `fighter.ts`, `hero.ts`, `elements/` | A hero in play, and what each element does |
| `armoury.ts`, `arms.ts`, `weapons.ts` | The weapons: their numbers, what they do, what they look like |
| `chains.ts`, `triggers.ts`, `motes.ts` | What sets off what, when it goes off, and the small spells only chains cast |
| `finals.ts` | The ultimates of those who fight with steel |
| `going.ts` | The two spells of each element that carry the hero somewhere |
| `spells.ts` | Everything that can be cast, with its coefficient, and what upgrades each can have |
| `barrage.ts`, `foes/greats.ts` | Salvos, and the great enemies |
| `combos.ts`, `reactions*.ts` | The 88 combos |
| `horde.ts`, `foes/` | The crowd: 21 kinds of soldier, their champions, and the things they bring |
| `boss.ts`, `warlords.ts`, `titan.ts` | What every boss has in common, and the first four bosses |
| `beasts/` | The other four bosses and the 24 minibosses. One table each, by land: its size, its legs, its attacks (when, where and how hard) and its clips. `monster.ts` plays the attacks, `rig.ts` moves the body: feet that plant themselves, springs, necks and tails that follow |
| `viewer.ts` | The model viewer |
| `battle.ts`, `run.ts`, `build.ts`, `deals.ts` | Battles, the road, boons and relics, bargains |
| `session.ts`, `net/` | Who is playing and from where; everything that goes between pages |
| `colossus.ts`, `moves.ts` | The bodies of Gorrog, Vesh and Azhrak: jointed models on springs, and the choreography of every blow |
| `forged.ts`, `models/` | The packs those bodies and the walls come in, fetched while the title is up |
| `ramparts.ts` | The broken wall round each land, laid out from the battle's seed |
| `hud.ts`, `screens.ts`, `icons.ts` | What is seen besides the world |
| `sound.ts`, `recorded.ts`, `foley.ts`, `recorded/` | What is heard. Music and most sounds are made in code; bosses, falls, footsteps and each land's air are recordings |

### Bodies, walls and recordings

- They are only seen and heard. What a boss hits, and when, is in `warlords.ts`, so pages in a party agree even if one
  is still fetching a model. Until its pack arrives a boss or wall is simply not drawn.
- The figures' numbers in `moves.ts` are poses at moments of a move. A move's blow lands at the time `warlords.ts`
  gives, so a change to one needs the same change to the other. The beasts keep both in the one table.
- The recordings the beasts use are listed in `recorded/CREDITS.md`. The older ones in `recorded/` came with the models from an earlier private build of the game. Their files carry no
  note of who made them or on what terms. Replace any that turn out not to be free to use: a sound with no recording
  falls back to the one made in code, where there is one.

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
