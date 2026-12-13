/** @param {string | boolean | null | undefined} value */
function displayValue(value) {
  if (typeof value === 'boolean') {
    return value ? 'Да' : 'Нет';
  }
  if (value === undefined) {
    return 'Поле отсутствует';
  }
  return value ?? 'Не задано';
}

/** @param {{ fields: Array<[string, string | boolean | null | undefined]> }} props */
export function ProfileFields({ fields }) {
  return (
    <dl className="profile-page__fields">
      {fields.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{displayValue(value)}</dd>
        </div>
      ))}
    </dl>
  );
}
