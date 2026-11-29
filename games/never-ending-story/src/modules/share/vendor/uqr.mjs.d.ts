export function encode(
  data: string,
  opts?: { ecc?: 'L' | 'M' | 'Q' | 'H'; border?: number },
): { version: number; size: number; data: boolean[][] };
