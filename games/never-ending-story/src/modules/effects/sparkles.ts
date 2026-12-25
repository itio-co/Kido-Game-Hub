/**
 * sparkles: layout + timing for ดาวดวงเล็กๆ วิ๊งๆ (tiny twinkling mini stars).
 * SparkleStars.svelte renders them; this file is pure so tests can check the layout.
 */
export interface SparkleSpec {
  /** Position inside the host, percent. */
  x: number;
  y: number;
  /** Size in px. */
  size: number;
  /** Seconds before it pops in. */
  delay: number;
  /** Twinkle period in seconds. */
  period: number;
  /** 0 = spark token, 1 = foam/light token, 2 = warm accent token. */
  tone: 0 | 1 | 2;
  points: 4 | 5;
  rotate: number;
}

/** Small deterministic PRNG so a given seed always lays stars the same way. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SparkleLayoutOptions {
  count?: number;
  seed?: number;
  minSize?: number;
  maxSize?: number;
  /** Keep stars inside this margin (percent). Default 4. */
  margin?: number;
  /** Seconds over which pop-ins are spread. Default 0.6. */
  spread?: number;
}

/**
 * Place `count` mini stars around the host: mostly near the edges / corners so the middle
 * (cats, stars, mascot) stays readable, alternating tones and 4/5-point shapes.
 */
export function sparkleLayout(options: SparkleLayoutOptions = {}): SparkleSpec[] {
  const count = Math.max(0, options.count ?? 12);
  const rnd = mulberry32(options.seed ?? 7);
  const margin = options.margin ?? 4;
  const minSize = options.minSize ?? 11;
  const maxSize = options.maxSize ?? 22;
  const spread = options.spread ?? 0.6;
  const out: SparkleSpec[] = [];
  for (let i = 0; i < count; i++) {
    // Walk around the border in order, jittered, so stars spread evenly instead of clumping.
    const t = (i + rnd() * 0.8) / count;
    const side = Math.floor(t * 4) % 4;
    const along = margin + ((t * 4) % 1) * (100 - margin * 2);
    const depth = margin + rnd() * 16;
    let x = along;
    let y = depth;
    if (side === 1) { x = 100 - depth; y = along; }
    else if (side === 2) { x = 100 - along; y = 100 - depth; }
    else if (side === 3) { x = depth; y = 100 - along; }
    out.push({
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      size: Math.round((minSize + rnd() * (maxSize - minSize)) * 10) / 10,
      delay: Math.round(rnd() * spread * 100) / 100,
      period: Math.round((0.7 + rnd() * 0.6) * 100) / 100,
      tone: (i % 3) as 0 | 1 | 2,
      points: i % 3 === 2 ? 5 : 4,
      rotate: Math.round(rnd() * 40 - 20),
    });
  }
  return out;
}

export const STAR4_POINTS = '50,0 61,39 100,50 61,61 50,100 39,61 0,50 39,39';
export const STAR5_POINTS = '50,2 61,38 99,38 68,60 79,96 50,74 21,96 32,60 1,38 39,38';
