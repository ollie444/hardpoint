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

Three acts of six stops and a boss: battle, choose a road, battle... About 25 minutes. Between battles everyone
picks one of three **boons**. Elites and bosses give **relics**. Gold is spent at the **market**.

| Act | Land | Host | Boss |
|---|---|---|---|
| 1 | Greenwood | Goblins | Warchief |
| 2 | The Barrows (skeletons) or the King's Road (soldiers), by the seed | | The Lich or the Stone Titan |
| 3 | The Burning Gate | Demons | The Demon Prince |

Battles: **rout** (kill so many), **totems** (break what calls them), **stand** (hold a beacon), **warlord** (kill the
champion), **caravan** (stop the wagons). Other stops: **elite**, **shrine** (a bargain), **market**, **camp**.

**Attunement:** a hero starts with one element. Alone, a second is offered after the first battle and a third after the
first boss. In company, the second comes after the first boss, since friends bring the others.

## Heroes

| Hero | Element | Hold | Q | E | R (ultimate) | Gift |
|---|---|---|---|---|---|---|
| Bao | Earth | Pellet Spray | Stomp | Mud Wave | Wake the Mountain: a stone titan of your own | Less hurt while casting |
| Cinder | Fire | Flamethrower | Flame Pillar | Fireball | Starfall: meteors | The burning pass it on when they die |
| Nerin | Water | Water Gun | Rainstorm | Tidal Wave | Maelstrom: drags all in, then erupts | Killing the Wet heals |
| Volta | Lightning | Zap | Thunderbolt | Ball Lightning | Tempest: bolts everywhere | Combos hurry cooldowns |
| Wren | Air | Blow | Whirlwind | Lift | Eye of the Storm: all in orbit, then hurled | Two rolls in a row |
| Brakka | Steel | Cleave | Leap | Bull Rush | Giant: grows huge | Kills quicken her swings |
| Oriel | Light | Sunbeam | Judgement | Sanctuary | Dawn: heals, revives, burns | Heals those near |
| Morrow | Shadow | Soul Siphon | Grave Hands | Hex | Army of the Dead | Some of the slain rise for him |

## Co-op

Every page runs the whole fight. Nobody waits for the network to swing.

- **Your hero is yours:** its place, health and hits are decided on your page. Others see it a moment later and play
  the same skills from the same build.
- **Kills belong to whoever dealt them.** Blows by another player's hero can throw an enemy but not kill it; the death
  comes from their page while the body is still in the air.
- **Bosses and elites** keep a separate tally of damage per player, so everybody adds up to the same health.
- **The host** decides who arrives, objectives and what bosses do, and sends round where everyone stands. If the host
  leaves, the next player carries on, since every page has it all.
- All of it goes over a link that only has to deliver each player's latest state (`net/link.ts`): an artifact's room, a
  peer connection, or another tab. Anything that must arrive is repeated until it is acknowledged.
- Also on one screen with gamepads, and with allies played by the computer.
