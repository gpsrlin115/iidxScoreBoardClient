const FILE_PATTERN = /^(\d{4})-(\d{4})_sp_score(?: \(\d+\))?\.csv$/i;
const MB = 1024 * 1024;

export function fileIssue(current, previous, iidxId) {
  if (!current) return 'currentRequired';
  if (previous.length > 5) return 'tooManyFiles';
  const files = [current, ...previous];
  if (files.some((file) => !Number.isSafeInteger(file?.size) || file.size < 1 || file.size > 2 * MB)) return 'fileSize';
  if (files.reduce((sum, file) => sum + file.size, 0) > 8 * MB) return 'totalSize';
  const player = String(iidxId ?? '').replace('-', '');
  for (const file of files) {
    const match = FILE_PATTERN.exec(file.name);
    if (!match) return 'fileName';
    if (match[1] + match[2] !== player) return 'GROWTH_WRONG_PLAYER';
  }
  return null;
}
