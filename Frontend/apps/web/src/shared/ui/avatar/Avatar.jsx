import './avatar.css';

/** @param {{ name: string, url: string | null, className: string }} props */
export function Avatar({ name, url, className }) {
  const classes = 'avatar ' + className;
  if (url) {
    return (
      <img
        className={classes}
        src={url}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
      />
    );
  }
  return (
    <span
      className={classes}
      aria-hidden="true"
    >
      {Array.from(name.trim())[0]}
    </span>
  );
}
