// Lightweight pixel particles that sit alongside pixelfx: sparks, debris, smoke puffs, thruster flame,
// after-images and shockwave rings. Everything snaps to whole pixels.

import { bayer } from "./gfx/pix";

interface P {
  kind: "spark" | "debris" | "smoke" | "flame" | "ring" | "ghost" | "ember";
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  color2?: string;
  gravity: number;
  img?: CanvasImageSource;
  ox?: number;
  oy?: number;
  /** For debris: the y at which it falls past the deck edge and should start fading. */
  floor?: number;
}

export class Particles {
  list: P[] = [];

  update(dt: number): void {
    for (const p of this.list) {
      p.life -= dt;
      // a ring stays where it went off: its vx is how fast it grows, not a drift
      if (p.kind === "ring") {
        p.size += dt * p.vx;
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === "smoke") {
        p.vx *= 0.97;
        p.vy *= 0.97;
        p.size += dt * 6;
      }
    }
    this.list = this.list.filter((p) => p.life > 0);
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (const p of this.list) {
      const k = Math.max(0, p.life / p.max);
      const x = Math.round(p.x), y = Math.round(p.y);
      switch (p.kind) {
        case "spark":
        case "ember": {
          ctx.fillStyle = k > 0.6 ? "#ffffff" : k > 0.3 ? p.color : (p.color2 ?? p.color);
          const s = p.size * (k > 0.5 ? 1 : 0.5) || 1;
          ctx.fillRect(x, y, Math.max(1, Math.round(s)), Math.max(1, Math.round(s)));
          if (p.kind === "spark" && k > 0.4) {
            // a short streak behind fast sparks
            ctx.globalAlpha = 0.5;
            ctx.fillRect(Math.round(p.x - p.vx * 0.02), Math.round(p.y - p.vy * 0.02), 1, 1);
            ctx.globalAlpha = 1;
          }
          break;
        }
        case "debris":
          ctx.globalAlpha = p.floor !== undefined && p.y > p.floor ? Math.max(0, 1 - (p.y - p.floor) / 40) : 1;
          ctx.fillStyle = p.color;
          ctx.fillRect(x, y, p.size, p.size);
          ctx.fillStyle = p.color2 ?? p.color;
          ctx.fillRect(x, y + p.size - 1, p.size, 1);
          ctx.globalAlpha = 1;
          break;
        case "smoke": {
          // dithered translucent puff
          const r = Math.round(p.size);
          ctx.fillStyle = p.color;
          for (let j = -r; j <= r; j++)
            for (let i = -r; i <= r; i++) {
              const d = (i * i + j * j) / (r * r + 0.01);
              if (d > 1) continue;
              if (bayer(x + i, y + j) < k * (1 - d * 0.6) * 0.8) ctx.fillRect(x + i, y + j, 1, 1);
            }
          break;
        }
        case "flame":
          ctx.fillStyle = k > 0.7 ? "#ffffff" : k > 0.4 ? (p.color2 ?? "#ffe26b") : p.color;
          ctx.fillRect(x, y, p.size, p.size);
          break;
        case "ring": {
          const r = p.size, ry = r * 0.6;
          ctx.fillStyle = p.color;
          ctx.globalAlpha = Math.min(1, k * 1.5);
          const n = Math.max(12, Math.round(r * 4));
          for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2;
            ctx.fillRect(Math.round(p.x + Math.cos(a) * r), Math.round(p.y + Math.sin(a) * ry), 1, 1);
          }
          ctx.globalAlpha = 1;
          break;
        }
        case "ghost":
          if (p.img) {
            ctx.globalAlpha = k * 0.55;
            ctx.drawImage(p.img, x - (p.ox ?? 0), y - (p.oy ?? 0));
            ctx.globalAlpha = 1;
          }
          break;
      }
    }
  }

  sparks(x: number, y: number, n: number, color: string, speed = 90, dir?: number, spread = Math.PI): void {
    for (let i = 0; i < n; i++) {
      const a = dir === undefined ? Math.random() * Math.PI * 2 : dir + (Math.random() - 0.5) * spread;
      const s = speed * (0.4 + Math.random() * 0.8);
      this.list.push({ kind: "spark", x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.7 - 30, life: 0.25 + Math.random() * 0.35, max: 0.6, size: Math.random() < 0.3 ? 2 : 1, color, color2: "#7a2a1a", gravity: 260 });
    }
  }

  embers(x: number, y: number, n: number, color: string): void {
    for (let i = 0; i < n; i++)
      this.list.push({ kind: "ember", x: x + (Math.random() - 0.5) * 10, y, vx: (Math.random() - 0.5) * 20, vy: -20 - Math.random() * 30, life: 0.6 + Math.random() * 0.8, max: 1.4, size: 1, color, color2: "#5a1a10", gravity: -10 });
  }

  debris(x: number, y: number, n: number, colors: string[], floor?: number, up = 60): void {
    for (let i = 0; i < n; i++)
      this.list.push({
        kind: "debris",
        x: x + (Math.random() - 0.5) * 16,
        y: y + (Math.random() - 0.5) * 6,
        vx: (Math.random() - 0.5) * 70,
        vy: -Math.random() * up,
        life: 1.0 + Math.random() * 0.6,
        max: 1.6,
        size: Math.random() < 0.4 ? 2 : 1,
        color: colors[i % colors.length],
        color2: colors[colors.length - 1],
        gravity: 300,
        floor,
      });
  }

  smoke(x: number, y: number, n: number, color = "#3a3448", rise = 14): void {
    for (let i = 0; i < n; i++)
      this.list.push({ kind: "smoke", x: x + (Math.random() - 0.5) * 8, y: y + (Math.random() - 0.5) * 4, vx: (Math.random() - 0.5) * 16, vy: -rise * (0.5 + Math.random()), life: 0.8 + Math.random() * 0.8, max: 1.6, size: 2 + Math.random() * 2, color, gravity: 0 });
  }

  flame(x: number, y: number, vx: number, vy: number, color: string): void {
    this.list.push({ kind: "flame", x, y, vx: vx + (Math.random() - 0.5) * 20, vy: vy + (Math.random() - 0.5) * 20, life: 0.12 + Math.random() * 0.12, max: 0.24, size: Math.random() < 0.5 ? 2 : 1, color, color2: "#ffe26b", gravity: 0 });
  }

  ring(x: number, y: number, color: string, speed = 120, life = 0.35, start = 4): void {
    this.list.push({ kind: "ring", x, y, vx: speed, vy: 0, life, max: life, size: start, color, gravity: 0 });
  }

  ghost(img: CanvasImageSource, x: number, y: number, ox: number, oy: number, life = 0.25): void {
    this.list.push({ kind: "ghost", x, y, vx: 0, vy: 0, life, max: life, size: 0, color: "", gravity: 0, img, ox, oy });
  }

  clear(): void {
    this.list.length = 0;
  }
}
