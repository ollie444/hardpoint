// Saved builds ("templates"): a player's own designs for lobbies, kept with their Discord account on the game
// server (or in this browser outside Discord). One JSON list per player; the server stores only lists that parse
// to legal builds, so a bad client can't fill it with junk.

import { cleanLoadout, loadoutProblems, type Loadout } from "../engine";

export interface BuildTemplate {
  name: string;
  loadout: Loadout;
}

export const MAX_TEMPLATES = 24;
export const MAX_TEMPLATE_BYTES = 48 * 1024;
export const TEMPLATE_NAME_MAX = 14;

/** A template name as shown and stored: upper case, plain characters, at most 14. */
export function cleanTemplateName(raw: unknown): string {
  return String(raw ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9 \-!?.']/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, TEMPLATE_NAME_MAX);
}

/** Parses a stored or uploaded list. Null if it isn't one; entries that aren't legal builds are dropped. */
export function parseTemplates(text: string): BuildTemplate[] | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(raw)) return null;
  const out: BuildTemplate[] = [];
  for (const x of raw.slice(0, MAX_TEMPLATES)) {
    const name = cleanTemplateName((x as { name?: unknown })?.name);
    const loadout = cleanLoadout((x as { loadout?: unknown })?.loadout);
    if (!name || !loadout || loadoutProblems(loadout).length) continue;
    if (out.some((t) => t.name === name)) continue;
    out.push({ name, loadout });
  }
  return out;
}

/** Why a body can't be stored as a player's templates, or null. */
export function templatesProblem(body: string): string | null {
  if (new TextEncoder().encode(body).length > MAX_TEMPLATE_BYTES) return "too many builds";
  const list = parseTemplates(body);
  if (!list) return "that isn't a list of builds";
  return null;
}
