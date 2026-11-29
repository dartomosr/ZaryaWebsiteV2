import { Link } from 'react-router';

/** @param {{ to: string, children: string }} props */
export default function HomeSectionLink({ to, children }) {
  return (
    <Link
      className="home-section-link"
      to={to}
    >
      <span className="home-section-link__content">
        <span className="home-section-link__label">{children}</span>
        <span
          className="home-section-link__stars"
          aria-hidden="true"
        >
          <span />
          <span />
          <span />
        </span>
      </span>
    </Link>
  );
}
