/** Pick a typist drill at random from every loaded lesson (category). */

import type { Drill, Lesson } from './sources';

export type LessonDrill = { lesson: Lesson; drill: Drill };

export function allDrills(lessons: readonly Lesson[]): LessonDrill[] {
  return lessons.flatMap((lesson) => lesson.drills.map((drill) => ({ lesson, drill })));
}

/** Returns a random drill from all lessons, or null when there are none. */
export function pickRandomDrill(
  lessons: readonly Lesson[],
  opts?: { avoid?: string; random?: () => number },
): LessonDrill | null {
  const all = allDrills(lessons);
  if (!all.length) return null;
  const avoid = opts?.avoid?.trim();
  const pool = avoid ? all.filter((item) => item.drill.id !== avoid) : all;
  const src = pool.length ? pool : all;
  const rnd = opts?.random ?? Math.random;
  return src[Math.floor(rnd() * src.length)] ?? src[0]!;
}
