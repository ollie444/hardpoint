// Sounds that are recordings and not made in the code: voices, blows and steps of the great ones, footsteps, how small
// enemies fall, and the air of each land. They are fetched after the first click, and until one is here it is not heard.

const FILES = import.meta.glob<string>("./recorded/*.mp3", { eager: true, query: "?url", import: "default" });

/** Each sound's takes: `clang-1.mp3` and `clang-2.mp3` are two of clang. */
export const TAPES: Record<string, string[]> = {};
for (const [path, url] of Object.entries(FILES)) (TAPES[path.slice("./recorded/".length).replace(/(-\d+)?\.mp3$/, "")] ??= []).push(url);

/** [loudness, least seconds between two of them] */
const LOUD: Record<string, [number, number]> = {
  hoof: [0.5, 0.07], woodStep: [0.8, 0.09], buzz: [0.55, 0.6], choir: [0.8, 0.8], organ: [0.7, 0.2], toll: [1, 0.3], howl: [0.9, 0.5], caw: [0.6, 0.25],
  stepRock: [0.95, 0.09], swingBig: [0.8, 0.12], heave: [0.6, 0.12], clang: [0.9, 0.12], scrape: [0.5, 0.16], rattle: [0.55, 0.12], chestBeat: [0.95, 0.1], crack: [0.9, 0.1], collapse: [1, 0.5], rubble: [0.7, 0.05], tell: [0.6, 0.15],
  whisper: [0.7, 0.4], moan: [0.85, 0.4], giggle: [0.4, 2], heart: [0.9, 0.5],
  fallGoblin: [0.42, 0.075], fallBone: [0.42, 0.07], fallSteel: [0.42, 0.075], fallImp: [0.42, 0.075], footGrass: [0.34, 0.12], footStone: [0.34, 0.12],
};
export const loudness = (name: string): [number, number] => LOUD[name] ?? [/^(roar|death)/.test(name) ? 1 : 0.85, 0.15];
/** The first to be left out when there is a lot to hear. */
export const minor = (name: string): boolean => name.startsWith("fall") && name !== "fallen" && name !== "fall";
