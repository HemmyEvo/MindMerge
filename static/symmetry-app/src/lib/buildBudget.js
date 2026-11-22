// Build size budget for the Custom UI bundle.
// The limits come from the community-reported free-app upload quota
// (250 files, 75 MB), which is stricter than the official Forge limits.

export const MAX_BUILD_FILES = 250;
export const MAX_BUILD_BYTES = 75 * 1024 * 1024; // 78,643,200

/**
 * Checks a build against the budget.
 * Returns { ok, problems }; `problems` names each failing rule.
 */
export function evaluateBuild({ fileCount, totalBytes, missingImages } = {}) {
  const problems = [];
  if (!(Number(fileCount) <= MAX_BUILD_FILES)) {
    problems.push(`The build has ${fileCount} files. The limit is ${MAX_BUILD_FILES}.`);
  }
  if (!(Number(totalBytes) <= MAX_BUILD_BYTES)) {
    problems.push(`The build is ${totalBytes} bytes. The limit is ${MAX_BUILD_BYTES}.`);
  }
  const missing = Array.isArray(missingImages) ? missingImages : [];
  if (missing.length > 0) {
    problems.push(`Missing guide images: ${missing.join(', ')}.`);
  }
  return { ok: problems.length === 0, problems };
}
