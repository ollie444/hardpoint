// Pixel icons, twelve by twelve. Each letter is a colour in INK; a dot is empty.

const INK: Record<string, string> = {
  g: "#6aac3b", d: "#8a5636", k: "#5a3626", s: "#b3b0b9", w: "#f6ecd2", m: "#6b4630", l: "#a97b52", c: "#e2c08d",
  r: "#d23a24", o: "#ff8a1f", y: "#ffd84a", a: "#8fe3f5", b: "#2f86d9", n: "#5b86c9", v: "#8a6cff", p: "#cfe6ff", e: "#8fa3c4", x: "#9a5cd6", z: "#4a2a70", t: "#c9d0dc", u: "#7b879c", q: "#ff7ad0",
};
/** The colour of a letter, if it has one. */
export const inkFor = (c: string): string | undefined => INK[c];
export const icon = (rows: string[]) => `<svg viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true">${rows.flatMap((r, y) => [...r].map((c, x) => (INK[c] ? `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${INK[c]}"/>` : ""))).join("")}</svg>`;

export const STOMP_ART = ["............", "...w....w...", "..w..ww..w..", ".....ww.....", "...gggggg...", "...dddddd...", "...dkddkd...", "...ddkddd...", "gg.dddkdd.gg", "dd.dkdddd.dd", "dk.ddddkd.kd", "dddddddddddd"];
export const SPRAY_ART = ["............", ".........ss.", ".....ss..sss", "w.w.ssss..s.", "....ssss....", ".w...ss.....", "w.w......ss.", ".....s..ssss", "ww..sss.ssss", ".w..sss..ss.", "w....s......", "............"];
export const MUD_ART = ["............", "....cccc....", "..ccllllc...", ".clllllllc..", ".cllm..mllc.", "cllm....mlc.", "cllm.....c..", "cllm........", "clllm.....c.", "clllmm..cclc", "lllllmmmllll", "mmmmmmmmmmmm"];

export const FLAMES_ART = ["............", ".........oo.", "......o.orro", "....oooyoooo", "...ooyyyyoor", "w.oyywwyyyo.", "wwyywwwyyoo.", "w.oyywwyyyoo", "...ooyyyyoor", "....oooyoooo", "......o.orr.", ".........o.."];
export const PILLAR_ART = ["....o.......", "....oo.o....", "...oyooo....", "...oyyoo....", "....oyyo....", "...ooyyo....", "...oywyo....", "...oywyoo...", "..ooywwyo...", "..oyywwyoo..", ".ooyywwyyoo.", "krrrrrrrrrrk"];
export const BALL_ART = ["o...........", ".oo.........", ".ooo.o......", "..oroooo....", "...ooyyyoo..", "..oooywyyoo.", "...oyywwyyo.", "....oywwwyyo", "...ooyywwyyo", "....ooyyyyoo", ".....ooyyoo.", ".......oo..."];
export const FIRE_ART = ["............", ".....o......", ".....oo.....", "..o.ooo.....", "..oooyoo.o..", ".oooyyoooo..", ".ooyyyyooo..", ".ooywyyyoo..", ".oyywwyyoo..", ".ooywwyyo...", "..ooyyyo....", "...oooo....."];

export const GUN_ART = ["............", "............", "..........a.", "....aaaaa.a.", "wwaaabbbaaa.", "wwabbbbbbba.", "wwaaabbbaaaw", "....aaaaa.a.", ".........a.a", "...........a", "..........a.", "............"];
export const RAIN_ART = ["....eeee....", "..eepppee...", ".epppppppee.", "eppppppppppe", "eeeeeeeeeeee", "............", "..a...a...a.", ".a..a...a...", "...b...b...b", "..a..a...a..", "b...b...b...", "..a...a...a."];
export const TIDE_ART = ["............", "......wwww..", "....wwaaaaw.", "...waabbbaaw", "..wabbbb.waw", "..abbbb...w.", ".wabbb......", ".abbbb....w.", "wabbbbb..waw", "abbbbbbwwaaa", "bbbbbbbbbbbb", "nnnnnnnnnnnn"];
export const WATER_ART = [".....a......", ".....a......", "....aba.....", "....aba.....", "...abbba....", "...abbbba...", "..abbbbba...", "..awbbbbba..", "..awbbbbba..", "..abwbbbba..", "...abbbba...", "....aaaa...."];

export const ZAP_ART = ["............", "..........v.", ".v..v....vy.", ".yv.yv..vyv.", "w.yvy.yvy.v.", "wwy.yv.y..yv", "w....y...v.y", ".v..v.yvy...", ".yvvy..y..v.", "..yy...v.vy.", "..........y.", "............"];
export const THUNDER_ART = ["......yyyy..", ".....yyyy...", "....yyyy....", "...yyyy.....", "..yyywwyy...", ".....wwy....", "....wwy.....", "....wy......", "...wy.......", "...y........", "..v.v..v.v..", ".vvvvvvvvvv."];
export const ORB_ART = ["...v....v...", "v...yyyy...v", ".v.yywwyy.v.", "..yywwwwyy..", ".vywwwwwwyv.", "..ywwwwwwy..", "..ywwwwwwyv.", ".vyywwwwyy..", "...yywwyy.v.", ".v..yyyy...v", "v..v....v...", "....v...v..."];

export const BLOW_ART = ["............", "......ppp...", ".....p...p..", ".........p..", "wwwwwwwww...", "............", "pppppppppppp", "............", "wwwwwwww....", "........w...", ".....w..w...", "......ww...."];
export const WHIRL_ART = [".pppppppppp.", "p..........p", ".wwwwwwwwww.", "..p......p..", "..wwwwwwww..", "...p....p...", "...wwwwww...", ".....p..p...", ".....www....", "....p..p....", ".....ww.....", "..ccccccc..."];
export const LIFT_ART = [".....ww.....", "....wwww....", "...ww..ww...", "..w..oo..w..", ".....oo.....", "....oooo....", "..p..oo..p..", ".pp.o..o.pp.", "..p......p..", "..p..pp..p..", ".....pp.....", ".pppppppppp."];

// Conditions that only a mix of two elements leaves.
export const ICE_ART = [".....pp.....", "..p..pp..p..", "...p.pp.p...", "....pwwp....", ".p..pwwp..p.", "ppppwaawpppp", "ppppwaawpppp", ".p..pwwp..p.", "....pwwp....", "...p.pp.p...", "..p..pp..p..", ".....pp....."];
export const CLAY_ART = ["....llll....", "...lccccl...", "....llll....", "...lcclll...", "..lccllllm..", ".lccllllllm.", ".lcllllkllm.", ".lclllkkllm.", ".llllkllllm.", "..lllklllm..", "...llllmm...", "....mmmm...."];

export const SUN_ART = [".....y......", "..y..y..y...", "...y...y....", ".....yy.....", ".y..ywwy..y.", "...ywwwwy...", "yy.ywwwwy.yy", "....ywwy....", ".y...yy...y.", "...y....y...", "..y..yy..y..", ".....yy....."];
export const CURSE_ART = ["....xxxx....", "..xxxxxxxx..", ".xxxxxxxxxx.", ".xwwxxxxwwx.", ".xwzwxxwzwx.", ".xxwwxxwwxx.", ".xxxxzzxxxx.", "..xxxxxxxx..", "...xwxwxx...", "...xzxzxz...", "............", "..x..x..x..."];

// Steel, light and shadow.
export const CLEAVE_ART = ["......tt....", ".....tttt...", "....ttwttt..", "...ttwwttt..", "...twwtttd..", "....wttdd...", ".....tdd....", "....ddd.....", "...dd.......", "..dd........", ".dd.........", "kd.........."];
export const LEAP_ART = ["....wwww....", "..ww....ww..", ".w........w.", "w..........w", "...........w", "..r.......w.", ".rrr...w.ww.", "..r....www..", ".rrr...www..", ".r.r........", "s..ss.s.ss.s", "ssssssssssss"];
export const RUSH_ART = ["............", "ww....rr....", "......rrr...", ".wwww..rrtt.", "......rrrttt", "www..rrrrttt", ".....rrr.tt.", ".wwwrrrr....", "....rr.rr...", "...rr...rr..", "..rr.....rr.", "............"];
export const GIANT_ART = ["...rrrrrr...", "..rrrrrrrr..", "..rwrrrrwr..", "..rrrwwrrr..", "...rrrrrr...", ".ttnnnnnntt.", "ttnnnnnnnntt", "tt.nnnnnn.tt", "...nnnnnn...", "...nn..nn...", "...kk..kk...", "..kkk..kkk.."];
export const BEAM_ART = ["...........y", ".........yyw", ".......yywwy", ".....yywwyy.", "y..yywwyy..y", ".yywwwy.....", ".ywwwy...y..", "yywwyy......", "ywwyy..y....", "yyy.y....y..", ".y....y.....", "..y........."];
export const JUDGE_ART = ["....ywwy....", "....ywwy....", "....ywwy....", "....ywwy....", "....ywwy....", "....ywwy....", "...yywwyy...", "...ywwwwy...", ".y.ywwwwy.y.", "y..ywwwwy..y", ".yywwwwwwyy.", "..yyyyyyyy.."];
export const HAVEN_ART = ["...yyyyyy...", "..y......y..", ".y...gg...y.", "y....gg....y", "y....gg....y", "y..gggggg..y", "y..gggggg..y", "y....gg....y", "y....gg....y", ".y...gg...y.", "..y......y..", "...yyyyyy..."];
export const DAWN_ART = [".....y......", ".y...y...y..", "..y.....y...", "....yyy.....", "...ywwwy....", "y.ywwwwwy.y.", "..ywwwwwy...", "oooooooooooo", "rrrrrrrrrrrr", ".zzzzzzzzzz.", "..zzzzzzzz..", "...zzzzzz..."];
export const SIPHON_ART = ["x..........x", ".xx......xx.", "..xxx..xxx..", "....xxxx....", "x...xqqx...x", ".xx.xqqx.xx.", "..xxxqqxxx..", "....xxxx....", "..xx.xx.xx..", ".x...xx...x.", "x....xx....x", ".....zz....."];
export const HANDS_ART = ["....w.w.....", "..w.w.w.....", "..w.w.w.w...", "..wwwww.w...", "..wwwwwww...", "...wwwww....", "...wwww.....", "....www..x..", ".x..www.xx..", "xxx.www.xxxx", "xxxxzzzxxxxx", ".zzzzzzzzzz."];
export const HEX_ART = [".....xx.....", "...xx..xx...", "..x......x..", ".x..xxxx..x.", ".x.xqqqqx.x.", "x.xqqzzqqx.x", "x.xqqzzqqx.x", ".x.xqqqqx.x.", ".x..xxxx..x.", "..x......x..", "...xx..xx...", ".....xx....."];
export const DEAD_ART = ["..ww....ww..", ".wzwz..wzwz.", ".wwww..wwww.", "..ww....ww..", ".xxxx..xxxx.", "x.xx....xx.x", ".....ww.....", "....wzzw....", "....wwww....", "...xxwwxx...", "..x.xxxx.x..", "....x..x...."];

// What each of the first five does when it does its worst.
export const TITAN_ART = ["...ssssss...", "..ssssssss..", "..sasssasss.", "..ssssssss..", ".ssssssssss.", "ssssaaaassss", "ss.saaaas.ss", "ss.ssssss.ss", "sss.ssss.sss", "sss.s..s.sss", "...ss..ss...", "..sss..sss.."];
export const STAR_ART = ["..........yy", ".y......yoo.", "yoo...yoo...", ".oor.oorr...", "..rr.rrk....", "....rkkk....", ".......y....", "..yy..yoo...", "yoor..oorr..", ".rrkk..rkk..", "..kk....kk..", "............"];
export const MAEL_ART = ["...pppppp...", ".pp.bbbb.pp.", "p.bb....bb.p", "pb..aaaa..bp", "b..a....a..b", "b.a..ww..a.b", "b.a.ww...a.b", "b..a...aa..b", "pb..aaa...bp", "p.bb....bb.p", ".pp.bbbb.pp.", "...pppppp..."];
export const TEMPEST_ART = [".eeeeeeeee..", "eeppeeeeeee.", "eeeeeeeppeee", ".eeeeeeeeee.", "..yy..yy..y.", ".yy..yy..yy.", ".yyy..yyy.yy", "..yy...yy..y", ".yy...yy..yy", ".y....y...y.", "v..v.v..v..v", ".v..v..v..v."];
export const EYE_ART = ["....pppp....", "..pp....pp..", ".p..wwww..p.", "p.ww....ww.p", "p.w..aa..w.p", "pw..aaaa..wp", "pw..aaaa..wp", "p.w..aa..w.p", "p.ww....ww.p", ".p..wwww..p.", "..pp....pp..", "....pppp...."];

// Stops on the road.
export const SWORDS_ART = ["t..........t", "tt........tt", ".tt......tt.", "..tt....tt..", "...tt..tt...", "....tttt....", ".....tt.....", "....tttt....", ".y.tt..tt.y.", "..yt....ty..", "..dy....yd..", ".d..y..y..d."];
export const SKULL_ART = ["...wwwwww...", "..wwwwwwww..", ".wwwwwwwwww.", ".wkkwwwwkkw.", ".wkrkwwkrkw.", ".wkkwwwwkkw.", ".wwwwkkwwww.", "..wwwwwwww..", "...wkwkww...", "...wwwwww...", "...kwkwkw...", "............"];
export const CROWN_ART = ["............", "y....yy....y", "yy...yy...yy", "yoy.yooy.yoy", "yooyoooyyooy", "yooooooooooy", "yoroyooyoroy", "yooooooooooy", "yyyyyyyyyyyy", "oooooooooooo", "............", "............"];
export const COIN_ART = ["....yyyy....", "..yyyyyyyy..", ".yyooooooyy.", ".yoyyyyyyoy.", "yyoyyooyyoyy", "yyoyyoyyyoyy", "yyoyyyoyyoyy", "yyoyyooyyoyy", ".yoyyyyyyoy.", ".yyooooooyy.", "..yyyyyyyy..", "....yyyy...."];
export const SHRINE_ART = [".....vv.....", "....vwwv....", "....vwwv....", ".....vv.....", "..ssssssss..", "...ssssss...", "...se..es...", "...se..es...", "...se..es...", "..ssssssss..", ".ssssssssss.", "dddddddddddd"];
export const CAMP_ART = [".....y......", "....yoy.....", "...yoooy....", "...oorooy...", "..yorrroo...", "..oorrroo...", "...orrro....", ".dd..rr..dd.", "..ddd..ddd..", "....dddd....", "..ddd..ddd..", ".kk......kk."];
export const HEART_ART = ["............", "..rrr..rrr..", ".rwwrrrrrrr.", ".rwrrrrrrrr.", ".rrrrrrrrrr.", ".rrrrrrrrrr.", "..rrrrrrrr..", "...rrrrrr...", "....rrrr....", ".....rr.....", "............", "............"];
