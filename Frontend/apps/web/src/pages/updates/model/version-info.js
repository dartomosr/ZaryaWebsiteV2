/** @param {string | null} version */
export function versionInfo(version) {
  const label = version?.trim();
  const match = label?.match(/^v?(\d+\.\d+)\.(\d+)(?:[-+].+)?$/i);
  if (!match) {
    return { branch: label || 'Без версии', type: 'other' };
  }
  return {
    branch: match[1],
    type: Number(match[2]) === 0 ? 'release' : 'patch',
  };
}
