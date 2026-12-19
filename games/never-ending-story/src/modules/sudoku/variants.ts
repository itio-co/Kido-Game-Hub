/** Variants by id. The original ships only classic; a later variant GDP adds its data here (no engine change). */
import { CLASSIC, type Variant } from './engine.ts';

export const VARIANTS: Readonly<Record<string, Variant>> = { classic: CLASSIC };
export function variantById(id: string): Variant {
  const v = VARIANTS[id];
  if (!v) throw new Error('unknown sudoku variant ' + id);
  return v;
}
