import { Link } from 'react-router';
import './star-action.css';

/**
 * @param {{ to: string, reverseStars?: boolean, children: string } | {
 *   onClick: () => void, disabled?: boolean, children: string
 * }} props
 */
export function StarAction(props) {
  const content = (
    <span className="star-action__content">
      <span className="star-action__label">{props.children}</span>
      <span
        className="star-action__stars"
        aria-hidden="true"
      >
        <span />
        <span />
        <span />
      </span>
    </span>
  );
  if ('to' in props) {
    return (
      <Link
        className={
          props.reverseStars
            ? 'star-action star-action--reverse-stars'
            : 'star-action'
        }
        to={props.to}
      >
        {content}
      </Link>
    );
  }
  return (
    <button
      type="button"
      className="star-action star-action--prominent"
      disabled={props.disabled}
      onClick={props.onClick}
    >
      {content}
    </button>
  );
}
