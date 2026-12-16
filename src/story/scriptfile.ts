// Reads script.txt, the plain-text script (its own top says how it's written), into scenes, the announcer's match
// lines and the name plates. Anything it can't read is skipped and reported by line number, never thrown: a typo
// loses a line, not the game. scriptProblems() also checks it against what the game needs.

export interface ScriptLine {
  /** The speaker as written (you, mechanic, gravelking...). */
  who: string;
  text: string;
  mood?: string;
  point?: string;
  /** Line number in the file. */
  at: number;
}

export interface ScriptScene {
  place?: string;
  lines: ScriptLine[];
  at: number;
}

export interface ParsedScript {
  scenes: Record<string, ScriptScene>;
  /** The announcer during matches, by moment. */
  calls: Record<string, string[]>;
  /** Name plates, by speaker. */
  names: Record<string, string>;
  errors: string[];
}

export function parseScript(text: string): ParsedScript {
  const out: ParsedScript = { scenes: {}, calls: {}, names: {}, errors: [] };
  let block: { kind: "scene"; id: string } | { kind: "call"; id: string } | { kind: "names" } | null = null;
  text.split(/\r?\n/).forEach((raw, i) => {
    const n = i + 1;
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    const head = /^==\s*(.+?)\s*==$/.exec(line);
    if (head) {
      const id = head[1];
      if (id === "names") block = { kind: "names" };
      else if (/^call\s+/.test(id)) {
        const k = id.replace(/^call\s+/, "");
        block = { kind: "call", id: k };
        if (out.calls[k]) out.errors.push(`line ${n}: "call ${k}" is in the file twice`);
        out.calls[k] = [];
      } else {
        block = { kind: "scene", id };
        if (out.scenes[id]) out.errors.push(`line ${n}: scene "${id}" is in the file twice`);
        out.scenes[id] = { lines: [], at: n };
      }
      return;
    }
    const m = /^([A-Za-z]+)\s*(?:\[([^\]]*)\])?\s*:\s*(.*)$/.exec(line);
    if (!m) {
      out.errors.push(`line ${n}: expected "speaker: what they say", got "${line.slice(0, 40)}"`);
      return;
    }
    if (!block) {
      out.errors.push(`line ${n}: this line isn't under a "== scene ==" heading`);
      return;
    }
    const who = m[1].toLowerCase(), body = m[3].trim();
    if (!body) {
      out.errors.push(`line ${n}: "${who}:" says nothing`);
      return;
    }
    const b = block as NonNullable<typeof block>;
    if (b.kind === "names") {
      out.names[who] = body;
      return;
    }
    if (b.kind === "call") {
      if (who !== "announcer") out.errors.push(`line ${n}: only the announcer speaks during matches ("call" blocks)`);
      else out.calls[b.id].push(body);
      return;
    }
    const scene = out.scenes[b.id];
    if (who === "place" && !m[2]) {
      scene.place = body;
      return;
    }
    const l: ScriptLine = { who, text: body, at: n };
    for (const tag of (m[2] ?? "").split(",").map((t) => t.trim()).filter(Boolean)) {
      const p = /^point\s*:?\s*(\w+)$/i.exec(tag);
      if (p) l.point = p[1].toLowerCase();
      else if (/^\w+$/.test(tag) && tag.toLowerCase() !== "point") l.mood = tag.toLowerCase();
      else out.errors.push(`line ${n}: can't read the tag "${tag}" (a mood, or "point something")`);
    }
    scene.lines.push(l);
  });
  return out;
}
