// The balance editor's changes, kept in this browser. The game lays them on top of its own values when it starts
// (main.ts); the editor (tuning.html) writes them.

import type { Tuning } from "../engine";
import { load, save } from "./store";

export const TUNING_KEY = "hp.tuning";

export function loadLocalTuning(): Tuning {
  try {
    const t = JSON.parse(load(TUNING_KEY) ?? "{}");
    return t && typeof t === "object" && !Array.isArray(t) ? (t as Tuning) : {};
  } catch {
    return {};
  }
}

export function saveLocalTuning(t: Tuning): void {
  save(TUNING_KEY, JSON.stringify(t));
}
