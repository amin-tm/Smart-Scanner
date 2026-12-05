import { QUALITY, type PageSizeId, type QualityId } from './types';

/** PDF points (72 per inch), shared by the renderer and export planner. */
export const PAPER_POINTS: Record<Exclude<PageSizeId, 'fit'>, readonly [number, number]> = {
  a4: [595.28, 841.89],
  a5: [419.53, 595.28],
  a3: [841.89, 1190.55],
  letter: [612, 792],
  legal: [612, 1008],
};

// Bound working memory for very large camera originals and custom PDF pages.
export const MAX_PRINT_PIXELS = 36_000_000;
export const MAX_SOURCE_PIXELS = 48_000_000;

export function printProfile(quality: QualityId, size: PageSizeId) {
  const q = QUALITY[quality];
  const paper = PAPER_POINTS[size === 'fit' ? 'a4' : size];
  const maxOut = Math.min(10_000, Math.round(Math.max(...paper) * q.dpi / 72));
  return { ...q, maxOut, srcMax: Math.round(maxOut * 1.25) };
}

/** Density that fits the image on the chosen paper without pretending to add detail. */
export function printDensity(width: number, height: number, size: PageSizeId): number {
  if (size === 'fit') return Math.max(1, Math.round(Math.max(width, height) * 72 / 841.89));
  const [short, long] = PAPER_POINTS[size];
  const [pw, ph] = width > height ? [long, short] : [short, long];
  return Math.max(1, Math.round(Math.max(width / pw, height / ph) * 72));
}
