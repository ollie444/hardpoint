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
// Ways to get about.
export const ROLLING_ART = ["....ssss....", "..sswwssss..", ".sswwsssssu.", ".swssssuusu.", "sssssuuussuu", "ssussssssuuu", "ssuussssuuuu", "sssussuusuuu", ".sssssssuuu.", ".usssuuuuuu.", "..uuuuuuuu..", "d.d.uuuu.d.d"];
export const BURROW_ART = ["......y.....", ".....yyy....", "....yyyyy...", "......y.....", ".gg...y..gg.", "gggg..y.gggg", "dddd..ydddd.", "dkdd.yy.ddkd", "ddd.yy..dddd", "dd.yyyyyyddd", "dkd.yyyyyddd", "dddd...ddddd"];
export const COMET_ART = ["............", ".........oo.", "...r..rooyyo", ".r...royyywo", "r..rooyywwwo", "..r.oyywwwwo", ".r.rooyywwwo", "r....royyywo", "...r..rooyyo", ".r.......oo.", "rororor.....", ".o.o.oro.r.."];
export const ROCKET_ART = ["......pppp..", ".......ppp..", "......p.pp..", ".....p...p..", "....p.......", "...ww.......", "..wyyw......", ".oyyyyo..o..", "royyyyyor...", "orooyyoooro.", ".rroooorrr..", "r.rr.rrr..r."];
export const SURF_ART = ["............", ".....aaaa...", "...aawwbba..", "..awwbbb.ba.", ".awbbb....b.", ".abbb.......", "abbb....dll.", "abbb..lllld.", "bbbbdlll..a.", "bbbbbb..aabb", "nbbbbbbbbbbn", "nnnnnnnnnnnn"];
export const SKATES_ART = ["...uuu......", "...utt......", "...utt......", "...uttu.....", "...utttuu...", "...utttttuu.", "...uuuuuuuu.", "....a....a..", ".aaaaaaaaaaa", "aw.......aa.", ".a.p..p.....", "p..a.p..a.p."];
export const FLASH_STEP_ART = ["vv.......yy.", "vv......yyy.", ".v.....yyy..", "vvv...yyy...", "v.v..yyyyyy.", ".v......yyy.", "v.v....yyy..", "v..v..yyy...", ".....yy...yy", "....yy....yy", "...y.....yyy", "..y.....y.y."];
export const RICOCHET_ART = ["............", ".y........y.", "yyy......yyy", ".yvv....v.y.", "...v...v....", "....v.v.v...", "....vv..v...", "....y....v..", "...yyy...v..", "v...y.....y.", ".vv......yyy", "...v......y."];
export const VAULT_ART = ["....pp......", "....pp...a..", "..pppp..a..a", ".p.pp..a..a.", "...ppp....a.", "..pp..p..a..", "..p......w..", ".a......ww..", "a..a...wwwww", ".a..a...ww..", "..a......w..", "............"];
export const WINGS_ART = ["............", "ww........ww", "wpw......wpw", ".wpww..wwpw.", ".wppww.wwpp.", "..wppwwppw..", "..wwppppww..", "...wpppw....", "....wppw....", ".....ww.....", "..a......a..", ".a.a.aa.a.a."];
export const GRAPNEL_ART = ["......t..t..", ".......t.tt.", "...tt..tt.t.", "....ttttt...", ".......tt...", "......uu.t..", ".....tt..t..", "....uu..tt..", "...tt.......", "..uu........", ".tt.........", "uu.........."];
export const BLADE_DANCE_ART = ["...tttttt...", ".ttt....ttt.", ".t........tt", "t....rr....t", "t...rccr....", "....rrrr....", "....rrrr...t", "t...r..r...t", "tt........t.", ".ttt....ttt.", "...tttttt...", "............"];
export const SUNFALL_ART = ["....yyyy....", ".....ww.....", ".....ww.....", "....ywwy....", "....ywwy....", "....ywwy....", "....ywwy....", "...yywwyy...", ".y.ywwwwy.y.", "..yywwwwyy..", "oyywwwwwwyyo", ".ooyyyyyyoo."];
export const MIRROR_ART = ["............", "..yy....pp..", "..yy....pp..", ".yyyy..pppp.", "yyyyyypppppp", "y.yy.yp.pp.p", "..yy....pp..", "..yy....pp..", ".yyyy..pppp.", ".y..y..p..p.", ".y..y..p..p.", ".y..y..p..p."];
export const WRAITH_ART = ["....xxxx....", "...xxxxxx...", "..xxzzzzxx..", "..xzqzzqzx..", "..xzzzzzzx..", "..xxzzzzxx..", ".xxxxxxxxxx.", "xx.xxxxxx.xx", "x..xxxxx...x", "....xxxx....", "..x..xxx....", "x......xx.x."];
export const NETHER_ART = ["....xxxx....", "..xxzzzzxx..", ".xxzzzzzzxx.", ".xzzqzzzzzx.", "xxzqzzzzzzxx", "xzqqqqqqqqqq", "xzqqqqqqqqqq", "xxzqzzzzzzxx", ".xzzqzzzzzx.", ".xxzzzzzzxx.", "..xxzzzzxx..", "....xxxx...."];
// Weapons.
export const SHURIKEN_ART = ["......u.....", ".....ut.....", ".....tw.....", "....ttw.....", "uttttttt....", ".uttkkttttw.", ".wttttkkttu.", "....tttttttu", ".....wtt....", ".....wt.....", ".....tu.....", ".....u......"];
export const KUNAI_ART = ["..........w.", "...w.....wt.", "...tw...wtt.", "...ttw.wttu.", "....tuwttu..", "....wuttu...", "w...ttuu....", ".wttttr.....", "..utttrr....", "....uukrr...", "......ru.r..", ".......r...."];
export const SICKLE_ART = ["...wwwwt....", ".wwtttuut...", "wwtu....ut..", "wt.......u..", "w.......kd..", ".......kd...", "......kd....", ".....kd.....", "....kd..u...", "...ku..u.u..", "....u.u...uu", ".....u....uu"];
export const LONGBOW_ART = ["......dl....", "......wdl...", ".....w..dl..", "....w....dl.", "...w.....rl.", "uuuuuuuuuuuw", "...w.....rl.", "....w....dl.", ".....w..dl..", "......wdl...", "......dl....", "............"];
export const VOLLEY_ART = ["..........w.", ".rr......wt.", "..uuuuuuuutw", ".rr......wt.", "....rr..w...", ".....uuutw..", "....rr..w...", ".........w..", "..rr....wt..", "...uuuuuutw.", "..rr....wt..", ".........w.."];
export const SPEAR_ART = [".........www", "........wttw", ".......wtttw", ".......rttw.", "......drrr..", ".....dl.r...", "....dl..r...", "...dl.......", "..dl........", ".dl.........", "dl..........", "l..........."];
export const KATANA_ART = ["..........w.", ".........wt.", "........wt..", ".......wtt..", "......wtt...", ".....wtt....", "....wtt.....", ".y.wtt......", "..yyt.......", "..ryy.......", ".rk..y......", "rk.........."];
export const IAI_ART = ["...........w", ".........ww.", ".......wwt..", "p....wwt....", ".p.wwt......", "..wwp.......", "wwt..pp.....", "t......ppp..", "...p......pp", "....ppp.....", ".......pppp.", "............"];
export const TWIN_ART = ["w..........w", "tw........wt", ".tw......wt.", "..tw....wt..", "...tw..wt...", "....twwt....", ".....tt.....", ".y..tuut..y.", "..yyt..tyy..", "..ryy..yyr..", ".rk.y..y.kr.", "rk........kr"];
export const PALMS_ART = ["............", "...c.c.c....", "...c.c.c.c..", "...c.c.c.c..", "...cccccccc.", ".c.cccccccc.", ".cccclcclcc.", "..cccclllcc.", "...cccccccc.", "...wwwwwww..", "...wrwrwrw..", "............"];
export const SHIKO_ART = ["............", "....cccc....", "....cccc....", "....cccl....", "....cccl....", "...ccccccc..", "..ccccccccc.", "..lcclcclcl.", "w..w....w..w", ".ddkdddkddd.", "ddkddkdddkdd", "............"];
export const SALT_ART = ["....w....w..", "......w.....", "..w.....w..w", ".....w......", "...w...w..w.", "w.....w.....", "...ccw..w...", "..cccc.w....", ".cccccc.....", ".ccccc......", "rrrcc.......", "rrr........."];
export const AXE_ART = ["....wttt....", "...wtttttd..", "..wttttudl..", "..wtttudltt.", "..wwtudl.tt.", "....wdl.tt..", "....dl......", "...dl...p...", "..dl...p....", ".dl...p..p..", ".l......p...", "......p....."];
export const MAUL_ART = [".yuuuuuuuuy.", ".yttttttuuy.", ".ytwttttuuy.", ".yttttttuuy.", ".yuuuuuuuuy.", ".....dl.....", ".....dl.....", ".....dl.....", ".....dl.....", "..w..dl..w..", ".w.w.dl.w.w.", "....yyyy...."];
export const FISTS_ART = ["............", "..sswssss...", ".swssssssu..", ".sssusssuss.", ".ssussussuu.", ".ssussussuu.", ".sssssssssu.", ".wssssssuuu.", "..sssssuuu..", "...ccccl....", "...ccccl....", "...llll....."];
export const BOLTS_ART = ["..r.........", ".ro...ooo...", "ro...oyywo..", ".r..oyywwo..", "...rooyyo...", "..r..ooo....", ".r......oo..", "......royyo.", ".oo..r.oywo.", "oywo.r..oo..", "oyyo........", ".oo........."];
export const TRIDENT_ART = [".......a.a.a", "......a.aba.", ".......abb.a", ".....a.bbba.", "......bbbb.a", ".....yybba..", "....yyy.....", "...ll.y.....", "..ll........", ".ll...a.....", "ll...a.a....", "l.....a....."];
export const DISCS_ART = ["............", "...yyyy.....", "..yywwyy.v..", ".yy....yyv..", ".yw.vv.wy.v.", ".yw.vv.wy...", ".yy....yy.v.", "..yywwyy.v..", "...yyyy.v...", ".v.....v.v..", "..v.v.v.....", "...v.v......"];
export const FAN_ART = ["....wwwww...", "..wwpwwpww..", ".wwpwwwpwww.", ".wpwbbbwwpw.", "wwwbbbbbwwww", "wrwwbbbwwrww", ".wrwwwwwrww.", "..wrwwwrww..", "...wrwrww...", "....rrr.....", ".....o......", ".....o......"];
export const MORNING_ART = [".....o..o...", "...o.yy.o...", "....yyyyy.o.", "..oyywwyyy..", "...yywwwyo..", "..oyyywyyy..", "....yyyyy.o.", "...oydyo....", "...o.dl.o...", ".....dl.....", ".....dl.....", ".....dl....."];
export const SCYTHE_ART = ["..wwwwwt....", "wwtttttttd..", "tu...uuttdl.", "u.......ldl.", ".........dl.", "........dl..", "..x.....dl..", ".x.....dl...", ".x.x...dl...", "..x...dl....", "......dl....", ".....dl....."];
// What chains set off.
export const ROCKFALL_ART = ["..p....p....", "..p..p.p..p.", ".....p......", "...ssss.....", "..swsssu....", ".sswssssuu..", ".sssssussu..", "..susssuu...", "...uuuuu....", "............", "w.dkddkdd.w.", "ddddddddddkd"];
export const BOMB_ART = ["........oy..", ".......l.wo.", "......l..o..", "...nnkk.....", "..nzzzzzk...", ".nzwzzzzzk..", ".zwzzzzzzz..", ".zzzzzzzzz..", ".zzzzzzzzz..", ".kzzzzzzzk..", "..kzzzzzk...", "....kkk....."];
export const SHARDS_ART = [".....a......", "..a.aw..a...", "..wa.a.aw...", "...wa..w....", ".a....p...aa", "aww..pwp.wwa", "....p.p.....", ".aw..p..wa..", ".a.a...a.a..", "....w.wa....", "....a..a....", "............"];
export const SPARKS_ART = ["yy.......yy.", ".yy.....yy..", "..yyv.vyy...", "...yywyy....", "....wwwv....", "yyyywwwyyyy.", "...vwwwyy...", "...yywyvyy..", "..yyv...vyy.", ".yy..v...yy.", ".y.......y..", "............"];
export const GUST_ART = ["............", "....pppp....", "..pp....pp..", ".p..wwww..p.", ".p.w....w.p.", "p..w.pp.w..p", "p..w..p.w..p", ".p..www.w.p.", ".p.....w..p.", "..pp.ww.pp..", "....pppp....", "............"];
export const RINGS_ART = [".....t......", "....ttw.....", ".t...t...t..", "ttw.....ttw.", ".t...u...t..", "....u.u.....", "t..u...u..t.", "tw..u.u..ttw", "t....u....t.", "..t.....t...", ".ttw.t.ttw..", "..t.ttw.t..."];
export const DARTS_ART = ["w...........", "tw..........", "utt.....w...", ".u.rr..wt...", "..ur..wtu...", "w.r..ru.....", "tw..rrr.....", "utt....w....", ".u.rr.wt....", "..ur.ru.....", "..r..rr.....", "............"];
export const LANCE_ART = ["y..........w", ".y.......yww", "......yywwyy", "...y.yywwyy.", "....yywwyy..", "...yywwyy...", "..yywwyy.y..", ".yywwyy.....", "yywwyy...y..", "wwyy........", "wy.......y..", "............"];
export const WISPS_ART = ["...xx.......", "..xqqx...x..", "..xqwx..xqx.", "...xx...xqx.", "..x......x..", ".x....x.....", "...x.x......", "......xxx...", ".xx..xqqqx..", "xqqx.xqwqx..", "xqwx..xxx...", ".xx....x...."];
// What the warriors have saved up.
export const HORIZON_ART = ["q....w....q.", "..q.wt......", "....w...q...", "wwwwwwwwwwww", "..twt....q..", ".q.w........", "...w..q...w.", "..w.....wwt.", ".q...wwwt...", "..wwwt...q..", "wwt.........", "...q....q..."];
export const BLACKRAIN_ART = [".zzzzzzzzz..", "zzzxzzzzxzzz", "zzzzzzzzzzzz", ".l.l..l..l..", "..l..l.l..l.", ".l.l..l..l..", "..l..l.l..l.", ".t.l..t..l..", ".w.t..w..t..", "...w.....w..", "............", "kkkkkkkkkkkk"];
export const SIX_ART = ["............", "..z......z..", ".zzz.rr.zzz.", "..z.kkkk.z..", ".zzz.ww.zzz.", ".zzzkkkkzzz.", "..z.kkkk.z..", ".z.rrrrrr.z.", "....kkkk....", "....k..k....", "....k..k....", "............"];
export const SHAKER_ART = [".....ww.....", "....wttw....", "...wttttw...", "...tttttt...", "..tsttsttt..", "..sstssttu..", ".ssssssssuu.", ".susssusuuu.", "w..........w", ".ww..ww..ww.", "...ww..ww...", ".yy......yy."];
