/**
 * Small shared limits with no imports, so both services can use them without
 * creating an import cycle (roundService <-> questionService).
 */

/** The PM may ask for a fresh question set at most this many times per round (R-QW-3.4). */
export const MAX_REGENERATIONS = 3;
