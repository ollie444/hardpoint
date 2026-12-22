// How the player likes the show, kept per browser: how fast rounds play out, and which action replays run.

import { load, save } from "./store";

export const SPEEDS = [1, 1.5, 2] as const;
export type Speed = (typeof SPEEDS)[number];

/** Action replays: after every knockout and at the end of the match, only the end-of-match highlights, or none. */
export const REPLAY_MODES = ["all", "end", "off"] as const;
export type ReplayMode = (typeof REPLAY_MODES)[number];

export const prefs = {
  speed: SPEEDS.find((s) => String(s) === load("hp.speed")) ?? (1 as Speed),
  replays: REPLAY_MODES.find((m) => m === load("hp.replays")) ?? ("all" as ReplayMode),
};

export function setSpeed(s: Speed): void {
  prefs.speed = s;
  save("hp.speed", String(s));
}

export function setReplays(m: ReplayMode): void {
  prefs.replays = m;
  save("hp.replays", m);
}
