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

/** @param {import('../../../entities/update/index.js').UpdateListItem[]} items */
export function buildVersionScale(items) {
  /** @type {Map<string,number>} */
  const branches = new Map();
  /** @type {Map<string,number>} */
  const indexById = new Map();
  const versions = items.map((item) => versionInfo(item.version));
  for (const [index, item] of items.entries()) {
    indexById.set(item.id, index);
    const { branch } = versions[index];
    const previous = branches.get(branch);
    // Newest first. Keep the oldest visible patch until the base release is found.
    if (previous === undefined || versions[previous].type !== 'release') {
      branches.set(branch, index);
    }
  }
  const marks = versions.map(({ branch, type }, index) => ({
    branch,
    type,
    isBranchMark: branches.get(branch) === index,
  }));
  return { branches, marks, indexById };
}
