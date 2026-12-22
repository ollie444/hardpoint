// Pixel icons, twelve by twelve. Each letter is a colour in INK; a dot is empty.

const INK: Record<string, string> = {
  g: "#6aac3b", d: "#8a5636", k: "#5a3626", s: "#b3b0b9", w: "#f6ecd2", m: "#6b4630", l: "#a97b52", c: "#e2c08d",
  r: "#d23a24", o: "#ff8a1f", y: "#ffd84a", a: "#8fe3f5", b: "#2f86d9", n: "#5b86c9", v: "#8a6cff", p: "#cfe6ff", e: "#8fa3c4",
};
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
