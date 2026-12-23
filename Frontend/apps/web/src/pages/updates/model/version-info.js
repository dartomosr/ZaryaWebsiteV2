// Модуль version-info.js — операции раздела model.
// A query can name a whole branch. Only three-part versions define a release or patch.
const versionPattern = /^v?(\d+\.\d+)(?:\.(\d+)(?:[-+].+)?)?$/i;

// versionInfo — извлекает сведения о версии.
// Вход: version — номер версии.
// Результат: объект с полями number, branch, type.
/** @param {string | null} version */
export function versionInfo(version) {
  const label = version?.trim();
  const match = label?.match(versionPattern);
  if (!match) {
    return { branch: label || 'Без версии', type: 'other', number: null };
  }
  const number = match[0].toLowerCase().replace(/^v/, '');
  if (match[2] === undefined) {
    return { branch: match[1], type: 'other', number };
  }
  return {
    number,
    branch: match[1],
    type: Number(match[2]) === 0 ? 'release' : 'patch',
  };
}

// buildVersionScale — формирует версию записи Scale.
// Вход: items — набор записей.
// Результат: объект с полями branches, marks, indexById.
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
  const marks = versions.map(({ branch, type }, index) => {
    return {
      branch,
      type,
      isBranchMark: branches.get(branch) === index,
    };
  });
  return { branches, marks, indexById };
}
