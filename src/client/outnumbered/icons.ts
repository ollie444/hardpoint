// Small pictures for the menus, drawn as text: # the colour itself, o lighter, x darker, w white, k dark.

import * as A from "./art";
import { boonOf } from "./build";
import type { ElementId } from "./heroes";
import { isSpell, type SpellId } from "./spells";

const ART: Record<string, string> = {
  // The eight elements
  earth: ".....o...../....oo#..../....o##..../...oo###.../...o####.../..oo##x##../..o###x###./.oo##xx###./.o###x####x/oo##xx###xx/###########",
  fire: ".....o...../....oo...../....o#..o../..o.o##.oo./..oo###o#../.oo##w####./.o##ww##x#./.o##www##x./..##ww##xx./...##w#xx../....###....",
  water: ".....o...../....oo...../....o#...../...oo##..../...o###..../..oo####.../..o#####.../.oo#####x../.ow####xx../..ow##xx.../...####....",
  lightning: "......oo.../.....oo#.../....oo#..../...oo#...../..oo####.../.oooo###.../....o##..../...o##...../..o##....../..##......./..#........",
  air: "...oooo..../..o....o.../.......o.../oooooooo.../..........o/.ooooooooo./.........../ooooooo..../.......o.../...o..o..../....oo.....",
  steel: ".oo....oo../oo##..##oo./o###oo###o./o###xx###o./oo##xx##oo./.oo.xx.oo../....xx...../....xx...../....xx...../....kk...../....kk.....",
  light: ".....o...../.o...o...o./..o.....o../....ooo..../...o###o.../oo.o#w#o.oo/...o###o.../....ooo..../..o.....o../.o...o...o./.....o.....",
  shadow: "...oooo..../..oo####.../.oo##...../.o##......./oo##......o/o###.....o./oo##......./.o###...o../.oo###o##../..oo####.../....###....",
  // What boons do
  fist: "..ooooo..../.o#o#o#o.../.o#o#o#oo../.o#####o#o./.oo####o#o./.o######xo./.oo####xx../..o####x.../..kkkkkk.../..o###x..../..o###x....",
  wide: "..ooooooo../.o.......o./o...ooo...o/o..o...o..o/o.o..#..o.o/o.o.###.o.o/o.o..#..o.o/o..o...o..o/o...ooo...o/.o.......o./..ooooooo..",
  clock: "...ooooo.../..o.....o../.o...#...o./o....#....o/o....#....o/o....###..o/o.........o/o.........o/.o.......o./..o.....o../...ooooo...",
  chain: ".ooo......./o..#o....../o...o....../o#.oooo..../.oo#...o.../..o..o..#../...o...oooo/....oooo..o/......o...o/......o#..o/.......ooo.",
  heart: "........... /.oo.....oo./oo##...##oo/ow##o.o###o/ow###o###xo/o########xo/.o######xo./..o####xo../...o##xo.../....oxo..../.....o.....",
  boot: "..oooo...../..o##o...../..o##o...../..o##o...../..o##o...../..o##oo..../..o####oo../..o######o./.oo#####xo./.kkkkkkkkk./...........",
  flame: ".....o...../....o#...../...o##.o.../..o###o#.../..o#w###o../.o##ww##o../.o#www##o../.o##ww#xo../..o###xo.../...oooo..../...........",
  stream: "........... /.oo......../o##o......./.oo.oo.o.../....###oooo/ooo.#######/....###oooo/.oo.oo.o.../o##o......./.oo......../...........",
  one: "ooooooooooo/o.........o/o...ooo...o/o..o...o..o/o..o...o..o/o..o...o..o/o..o.o.o..o/o..o..o...o/o...oo.o..o/o.........o/ooooooooooo",
  two: "ooooooooooo/o.........o/o..ooooo..o/o..o......o/o..o......o/o..oooo...o/o..o......o/o..o......o/o..ooooo..o/o.........o/ooooooooooo",
  horns: "o.........o/oo.......oo/o#o.....o#o/.o##ooo##o./..o#####o../..#k###k#../..#kk#kk#../..#######../..x#kkk#x../...x###x.../....xxx....",
  blood: ".....o...../....oo...../....o#...../...oo#..../...o###..../..oo####.../..ow###x.../..ow###x.../..oo##xx.../...o#xx..../....xx.....",
  eye: "........... /...ooooo.../..o.....o../.o..###..o./o..#kk##..o/o..#kw##..o/o..#####..o/.o..###..o./..o.....o../...ooooo.../...........",
  mask: ".ooooooooo./o#########o/o#kk###kk#o/o##kk#kk##o/o####k####o/o#########o/.o#kkkkk#o./.o#k#k#k#o./..o#####o../...ooooo.../...........",
  coin: "...ooooo.../..o#####o../.o##www##o./o##w###x##o/o##w######o/o##w######o/o##w###x##o/.o##www##o./..o####xo../...ooooo.../...........",
  lock: "............/....oooo..../...o....o.../...o....o.../...o....o.../..oooooooo../..o######o../..o##oo##o../..o##oo##o../..o###o##o../..o######o../..oooooooo..",
  shield: "ooooooooooo/o####w####o/o####w####o/o####w####o/owwwwwwwwwo/o####w####o/o####w###xo/.o###w##xo./..o##w#xo../...o#wxo.../....ooo....",
  roll: "...ooooo.../..o.....o../.o..###...o/o..#####.oo/o.###w##.../o.##w###..o/o.#####..o./.o..##..oo./..o....o#../...oooo...../...........",
  mind: "...ooooo.../..o.....o../.o..ooo..o./o..o...o..o/o.o..o..o.o/o.o.oo..o.o/o.o....o..o/o..oooo..o./.o......o../..oooooo.../...........",
  crowd: ".o..oo...o./o#o.##..o#o/.#..##...#./###o##o.###/.#.####.#.#/...####..../..o.##..o../.o#o##.o#o./..#.#.#.#../.###...###./..#.....#..",
  skull: "..ooooooo../.ow#####xo./ow#######xo/o#kk###kk#o/o#kk###kk#o/o####k####o/.o###k###o./..o#####o../..o#k#k#o../..oxkxkxo../...ooooo...",
  bowl: "...ooooo.../..o#####o../.ow#k#k##o./o##k#####xo/o###k####xo/o########xo/o#######xxo/.o#####xxo./..oxxxxxo../...ooooo.../...........",
  bomb: "........w../.......o.w./.....oo..../...ooooo.../..o#####o../.ow######o./.ow#####xo./.o######xo./.oo####xxo./..oxxxxxo../...ooooo...",
  echo: "..o..o..o../.oo.oo.oo../.o#.o#.o#../oo#oo#oo#../o#.o#.o#.../o#.o#.o#.../oo#oo#oo#../.o#.o#.o#../.oo.oo.oo../..o..o..o../...........",
  star: ".....o...../.....#...../....o#o..../....###..../oo#######oo/.o##www##o./...##w##.../...#####.../..o##.##o../..o#...#o../.o.......o.",
  scythe: "..oooooo.../.o######x../o##oooo#xx./oo.....xx../......xk.../.....xk..../....xk...../...xk....../..xk......./.xk......../.k.........",
  wing: "ooo......../.o##oo...../..o####oo../...o#####o./oooo####xo./.o#######x./..o####xx../...oo###x../.....o##x../......oxx../.......x...",
  clover: "...oo.oo.../..o##o##o../..o#####o../.oo##w##oo./o###www###o/o####w####o/.oo#####oo./..o##k##o../..o#oko#o../...o.k.o.../.....kk....",
  fork: "..o.....o../..o#...#x../..o#...#x../..o#...#x../..o#...#x../..o##.##x../...o###x.../....o#x..../.....#...../.....#...../....o#x....",
  bead: "....ooo..../..oo...oo../.o#.....#o./.o.......o./o#.......#o/.o.......o./.o#.....#o./..oo...oo../....o#o..../.....w...../....www....",
  // Relics
  feather: ".......ooo./.....oo##o./....o##w#o./...o##w##o./..o##w###../..o#w###x../.o#w####.../.ow###x..../.w#xx....../w........../w..........",
  glass: ".oo.....oo./o..oo.oo..o/o.w..o...xo/o.w..k....o/o...k.....o/.o...k...o./..o.k...o../...o.k.o.../....oko..../.....o...../...........",
  crown: "o....o....o/oo..o#o..oo/o#o.o#o.o#o/o##o###o##o/o####w####o/o###www###o/o####w####o/oxxxxxxxxxo/o#########o/ooooooooooo/...........",
  drum: "..ooooooo../.owwwwwwwo./owwwwwwwwwo/o#owwwwwo#o/o##ooooo##o/o#x##x##x#o/o##x#x#x##o/o#x##x##x#o/oo##x#x##oo/..ooooooo../...........",
  bottle: "....kk...../....oo...../....oo...../...o..o..../..o....o.../.o..w#..o../.o.w##..o../.o..##w.o../.o.#w#..o../.oo####oo../..oooooo...",
  egg: "....ooo..../...o###o.../..ow####o../..ow#x##o../.ow##x###o./.o#x####xo./.o#x###x#o./.o####x#xo./.oo###x#xo./..o####xo../...ooooo...",
  magnet: "oooo...oooo/owwo...owwo/owwo...owwo/o##o...o##o/o##o...o##o/o##o...o##o/o##oo.oo##o/o###ooo###o/.o#######o./..oo###oo../....ooo....",
  boots: "..oooo...../..owwo...../..o##o...../..o##o...../..o##o...../..o##oo..../..owwwwoo../..o######o./.oo######o./.oooooooooo/..k..k..k..",
  gem: "...ooooo.../..o##w##o../.o##w####o./oooooooooo./o#w#o##x#o./.o#wo##xo../..o#o#xo.../...ooxo..../....oo...../...........",
  candle: ".....o...../....o#o..../....#w#..../.....#...../....kk...../...owwo..../...owwo..../...owwo..../...ow#o..../.oowwwwoo../.oooooooo..",
  ring: "....www..../...w###w.../....w#w..../...ooooo.../..oo...oo../.oo.....oo./.o.......o./.o.......o./.oo.....oo./..oo...oo../...ooooo...",
  thorns: "o....o....o/.o..o#o..o./..oo###oo../...#####.../.o###w###o./o###www###o/.o###w###o./...#####.../..oo###oo../.o..o#o..o./o....o....o",
  bag: "....k.k..../.....k...../....ooo..../...o#w#o.../..o#####o../.o##kkk##o./.o#k#k#k#o./.o##kkk##o./.o###k##xo./..o####xo../...ooooo...",
  glasshour: "ooooooooooo/.o.......o./.o.#####.o./..o.###.o../...o.#.o.../....o#o..../...o.#.o.../..o..#..o../.o..###..o./.o#######o./ooooooooooo",
  dice: ".ooooooooo./owwwwwwwwwo/owkwwwwwkwo/owwwwwwwwwo/owwwwwwwwwo/owwwwkwwwwo/owwwwwwwwwo/owwwwwwwwwo/owkwwwwwkwo/owwwwwwwwwo/.ooooooooo.",
  lens: "..ooooo..../.o.....o.../o..ww...o../o.ww..#.o../o.w..##.o../o...##..o../.o.....o.../..oooookk../.......kkk./........kkk/.........kk",
  tooth: ".ooooooooo./.ow#####xo./.ow#####xo./..ow###xo../..ow###xo../...ow#xo.../...ow#xo.../....owo..../....owo..../.....o...../...........",
  shard: ".....o...../....owo..../....o#o..../...ow##o.../...o#k#o.../..ow#k#xo../..o##k##o../.ow##k##xo./.o##k####o./ow##k####xo/ooooooooooo",
  bell: ".....k...../....ooo..../...o#w#o.../..o##w##o../..o#w###o../..o#w##xo../..o####xo../.o#####xxo./ooooooooooo/....kkk..../.....k.....",
  salve: "...ooooo.../...o###o.../..ooooooo../.o#######o./.o###w###o./.o###w###o./.o#wwwww#o./.o###w##xo./.o###w##xo./.o####xxxo./..ooooooo..",
  // Places on the road
  battle: "w.........w/ww.......ww/.ww.....ww./..ww...ww../...ww.ww.../....www..../...ww.ww.../.kww...wwk./..kk...kk../.k.k...k.k./k.........k",
  elite: "o...o...o../oo.ooo.oo../ooooooooo../.wwwwwww.../w#######w../wkk##kk#w../wkk##kk#w../w###k###w../.w#####w.../.w#k#k#w.../..wwwww....",
  boss: "o.........o/oo.......oo/ow#.....#wo/.o#######o./..#######../.k#kk#kk#k./..#kk#kk#../..###k###../...#####.../...#k#k#.../...x#x#x...",
  shrine: ".....o...../....o#o..../...o###o.../..ooooooo../...#k#k#.../...#...#.../...#.w.#.../...#www#.../..o#####o../.oo#####oo./ooooooooooo",
  market: ".oooooooo../o#w#w#w#wo./o#w#w#w#wo./.o.o.o.o.../.k......k../.k.ow...k../.k.oo.w.k../.kkkkkkkk../.k##k##kk../.k......k../.k......k..",
  camp: ".....k...../.....#...../....o#x..../....o#x..../...o##xx.../...o#kxx.../..o##kkxx../..o#kkkxx../.o##kkkxxx./.o#kkkkkxx./ooooooooooo",
  totems: "w..ooo..w../.wo###ow.../..#k#k#..../..#####..../r.#www#.r../.oo###oo.../..#k#k#..../..#####..../..#www#..../..#####..../.kkkkkkk...",
  stand: ".....o...../..o..o..o../...o.w.o.../.....w...../.oo.www.oo./....www..../...o.w.o.../..o..#..o../.....#...../....###..../...#####...",
  warlord: "o....o....o/oo..o#o..oo/o#o.o#o.o#o/o##o###o##o/o####w####o/o###www###o/o####w####o/oxxxxxxxxxo/o#########o/ooooooooooo/...........",
  caravan: "..ooooooo../.owwwwwwwo./owwwwwwwwwo/owwwwwwwwwo/o#########o/ooooooooooo/.kk.....kk./k##k...k##k/k##k...k##k/.kk.....kk./...........",
  // Shrines
  stone: "...ooooo.../..o#####o../.o##www##o./.o#wwwww#o./.o##www##x./.o#######x./.##k###k#x./.####k###x./.#######xx./#########xx/kkkkkkkkkkk",
  well: "..ooooooo../.ooooooooo./.k.......k./.k...w...k./.k...w...k./.k..kkk..k./ooooooooooo/#ww#www#ww#/x#########x/x#k##k##k#x/.xxxxxxxxx.",
  smith: "....w....../.w....w..../...w....www/........w#w/.oooooooo.../o########o./..#######../....###..../....###..../...#####.../..xxxxxxx..",
  post: "....kk...../.oooooooo../.o#######o./.oooooooo../....kk...../..oooooooo./.o#######o./..oooooooo./....kk...../....kk...../..k.kk.k...",
  cards: ".....ooooo./.....o###o./.oooo#r##o./.owwwo##o./.owrwwo#o../.orrrwo#o../.owrwwoo.../.owwwwwo.../.oooooooo../.........../...........",
  giant: "......w.w../.....w.w.../...oooo..../..o####o.../.o######o../.o#kk##kk./.o######o../oo######ooo/o#########o/###########/xxxxxxxxxxx",
  idol: "...ooooo.../..o#####o../..#wk#kw#../..#######../..#kwwwk#../...#####.../.o##www##o./o#.#####.#o/..#######../.ooooooooo./xxxxxxxxxxx",
  chance: ".oo.....oo./oo##...##oo/ow##o.o###o/ow###w###xo/o###www##xo/.o##www#xo./..o##w#xo../...o##xo.../....oxo..../.....o...../...........",
  stew: "..w...w..../...w...w.../..w...w..../.........../ooooooooooo/.o#o##o##o./.o#######o./.o######xo./..o####xo../...ooooo.../...........",
  // Keepsakes
  "k-purse": "...ww.ww.../....ooo..../.....x...../...ooooo.../..o#####x../.o###w###x./.o##w####x./.o#######x./.o######xx./..xxxxxxx../...........",
  "k-ear": ".........../ooo......../o##ooo...../.o#####oo../.o##x####o./..o##xx##o./..o####x#x./...o###x#x./....o##kk../.....ookk../...........",
  "k-boots": ".........../..ooooo..../..o###x..../..o###x..../..o###x..../..o###xoo../..o######o./..o#######x/..xxxxxxxxx/..kk.....kk/...........",
  "k-whistle": "......w..w./.......w.../......w..w./.........../ooooooooo../o###kk###o./xo#######x./.x#o###o#x./.x##ooo##x./..x#####x../...xxxxx...",
  "k-pages": ".........../.oo....oo../o##oo.o##oo/o#xxo.o#xxo/o####o####o/o#xxxo#xxxo/o####o####o/o#xx#o#xx#o/o####o####o/.xxxxoxxxx./....www....",
  "k-coal": "....r....../......r.r../...r..r..../.........../...kkkkk.../..kkrkkkk../.kkr#rkkkk./.krk#kr#kk./.kkkr#rkkk./..kkkrkkk../...........",
  "k-knot": ".........../.oo.....oo./o##o...o##o/o#x#o.o#x#o/o#..#o#..#o/.o#..#..#o./..o##o##o../..o#x.x#o../.o#x...x#o./.ox.....xo./...........",
  "k-ring": ".....w...../....w#w..../.....w...../...ooooo.../..o##x##o../.o#x...x#o./.o#.....#x./.o#.....#x./.o#x...x#x./..o#xxx#x../...xxxxx...",
  "k-stone": "....oooo.../...o####o../..o######x./.o##rr###x./.o#rwwr##x./.o#rwwr##x./.o##rr###x./..o#####x../...xxxxx.../..kkkkkkk../...........",
};
/** Boons that change a skill wear its picture. */
const SKILL: Record<string, string[]> = {};
const SPELL: Partial<Record<SpellId, string[]>> = {
  "earth.held": A.SPRAY_ART, "earth.first": A.STOMP_ART, "earth.second": A.MUD_ART, "fire.held": A.FLAMES_ART, "fire.first": A.PILLAR_ART, "fire.second": A.BALL_ART,
  "water.held": A.GUN_ART, "water.first": A.RAIN_ART, "water.second": A.TIDE_ART, "lightning.held": A.ZAP_ART, "lightning.first": A.THUNDER_ART, "lightning.second": A.ORB_ART,
  "air.held": A.BLOW_ART, "air.first": A.WHIRL_ART, "air.second": A.LIFT_ART, "steel.first": A.LEAP_ART, "steel.second": A.RUSH_ART,
  "light.held": A.BEAM_ART, "light.first": A.JUDGE_ART, "light.second": A.HAVEN_ART, "shadow.held": A.SIPHON_ART, "shadow.first": A.HANDS_ART, "shadow.second": A.CURSE_ART,
  "earth.third": A.ROLLING_ART, "earth.fourth": A.BURROW_ART, "fire.third": A.COMET_ART, "fire.fourth": A.ROCKET_ART, "water.third": A.SURF_ART, "water.fourth": A.SKATES_ART, "lightning.third": A.FLASH_STEP_ART, "lightning.fourth": A.RICOCHET_ART, "air.third": A.VAULT_ART, "air.fourth": A.WINGS_ART, "steel.third": A.GRAPNEL_ART, "steel.fourth": A.BLADE_DANCE_ART, "light.third": A.SUNFALL_ART, "light.fourth": A.MIRROR_ART, "shadow.third": A.WRAITH_ART, "shadow.fourth": A.NETHER_ART,
  "arm.shuriken": A.SHURIKEN_ART, "arm.kunai": A.KUNAI_ART, "arm.sickle": A.SICKLE_ART, "arm.longbow": A.LONGBOW_ART, "arm.volley": A.VOLLEY_ART, "arm.spear": A.SPEAR_ART, "arm.katana": A.KATANA_ART, "arm.iai": A.IAI_ART, "arm.twin": A.TWIN_ART,
  "arm.palms": A.PALMS_ART, "arm.shiko": A.SHIKO_ART, "arm.salt": A.SALT_ART, "arm.cleave": A.CLEAVE_ART, "arm.axe": A.AXE_ART, "arm.maul": A.MAUL_ART, "arm.fists": A.FISTS_ART, "arm.bolts": A.BOLTS_ART, "arm.trident": A.TRIDENT_ART, "arm.discs": A.DISCS_ART, "arm.fan": A.FAN_ART, "arm.star": A.MORNING_ART, "arm.scythe": A.SCYTHE_ART,
  "earth.mote": A.ROCKFALL_ART, "fire.mote": A.BOMB_ART, "water.mote": A.SHARDS_ART, "lightning.mote": A.SPARKS_ART, "air.mote": A.GUST_ART, "steel.mote": A.RINGS_ART, "steel.dart": A.DARTS_ART, "light.mote": A.LANCE_ART, "shadow.mote": A.WISPS_ART,
};
Object.assign(SKILL, SPELL);
const OF: Record<string, string> = {
  cinders: "boot", static: "roll", parting: "bomb", martyr: "heart", tailwind: "wing", plague: "skull", restless: "skull", bounding: "boot",
  might: "fist", reach: "wide", haste: "clock", odds: "dice", cast: "wide", chain: "chain", hide: "heart", feet: "boot", inner: "flame", slayer: "horns", leech: "blood",
  keen: "eye", rage: "mask", greed: "coin", plate: "shield", second: "roll", mind: "mind", outnumbered: "crowd", last: "skull", mercy: "scythe", bowling: "bowl", volatile: "bomb", ward: "shield", aftermath: "star", echo: "echo", domino: "stream", stubborn: "blood", undying: "skull", encore: "star",
  legs: "boot", fleet: "roll", runner: "boots", chase: "horns", quicksilver: "wing", tinder: "flame", sandals: "boots",
  scar: "scythe", oath: "fist", hurry: "clock", sprawl: "wide", heart: "gem", bracelet: "ring",
  "p-heavy": "chain", "p-open": "one", "p-prey": "scythe", "p-frenzy": "clock", "p-crescendo": "star", "p-more": "crowd", "p-rico": "echo", "p-burst": "bomb", "p-back": "roll", "p-seek": "eye", "p-split": "stream", "p-giant": "gem", "p-through": "stream", "p-ring": "star", "p-wave": "wing", "p-spin": "roll", "p-long": "wide", "p-twice": "echo", "p-parry": "shield", "p-red": "blood", "p-thousand": "scythe",
  "p-after": "echo", "p-line": "stream", "p-wide": "wide", "p-pull": "magnet", "p-spikes": "thorns", "p-meteor": "egg",
};
const INK: Record<ElementId, string> = { earth: "#d79a5b", fire: "#ff7a3c", water: "#5cb8ff", lightning: "#ffd84a", air: "#c9efff", steel: "#b9c4d6", light: "#ffe89a", shadow: "#b07cf0" };
export const inkOf = (e: ElementId): string => INK[e];
export const RARE: Record<string, string> = { common: "#c9cde0", rare: "#69b7ff", epic: "#d58bff", bargain: "#ff7a7a", chain: "#7df0c8", infusion: "#ffb14a", relic: "#ffc35c" };

const drawn = new Map<string, string>();
const mix = (hex: string, to: number, k: number) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - k) + to * k).toString(16).padStart(2, "0")).join("");
/** A picture by name, in a colour, as a data URL. */
export function icon(name: string, ink = "#e8e4d4"): string {
  const key = name + ink;
  let url = drawn.get(key);
  if (url) return url;
  const rows = (ART[name] ?? ART.star).split("/").map((r) => r.replace(/ /g, "")), c = document.createElement("canvas"), g = c.getContext("2d")!;
  c.width = c.height = 13;
  const paint: Record<string, string> = { "#": ink, o: mix(ink, 255, 0.45), x: mix(ink, 0, 0.35), w: "#fffdf2", k: "#2a2438", r: "#e0483c" };
  const wide = Math.max(...rows.map((r) => r.length)), ox = 1 + Math.floor((11 - wide) / 2);
  const each = (fn: (x: number, y: number, ch: string) => void) => rows.forEach((r, y) => [...r].forEach((ch, x) => ch !== "." && fn(x + ox, y + 1, ch)));
  g.fillStyle = "#14101f";
  each((x, y) => g.fillRect(x - 1, y - 1, 3, 3));
  each((x, y, ch) => { g.fillStyle = paint[ch] ?? ink; g.fillRect(x, y, 1, 1); });
  url = c.toDataURL();
  drawn.set(key, url);
  return url;
}
/** A skill's picture, outlined like the rest. */
function outlined(id: string): string {
  return pictured(id, SKILL[id]);
}
/** Any picture drawn in letters, outlined. */
export function pictured(id: string, rows: string[]): string {
  const key = `skill.${id}`, had = drawn.get(key);
  if (had) return had;
  const c = document.createElement("canvas"), g = c.getContext("2d")!, each = (fn: (x: number, y: number, ink: string) => void) => rows.forEach((r, y) => [...r].forEach((ch, x) => { const ink = A.inkFor(ch); if (ink) fn(x + 1, y + 1, ink); }));
  c.width = c.height = 14;
  g.fillStyle = "#14101f";
  each((x, y) => g.fillRect(x - 1, y - 1, 3, 3));
  each((x, y, ink) => { g.fillStyle = ink; g.fillRect(x, y, 1, 1); });
  const url = c.toDataURL();
  drawn.set(key, url);
  return url;
}
/** The picture of a boon, a relic or an element. */
export function iconOf(id: string): string {
  const b = boonOf(id);
  if (isSpell(id)) return outlined(id);
  if (b?.gain) return outlined(b.spell!);
  // What changes one spell wears its picture; a chain, that of what it casts.
  if (b?.spell || b?.chain) return outlined(b.spell ?? b.chain!.what.id);
  if (b?.infuse) return icon(b.infuse, INK[b.infuse]);
  if (b) return icon(b.of && !OF[id] ? b.of : OF[id] ?? id, b.of ? INK[b.of] : RARE[b.rarity]);
  if (id in INK) return icon(id, INK[id as ElementId]);
  if (id === "sandals") return icon("boots", "#ffe89a");
  return icon(id === "heart" ? "gem" : id === "glass" ? "glass" : OF[id] && !ART[id] ? OF[id] : id, RARE.relic);
}
