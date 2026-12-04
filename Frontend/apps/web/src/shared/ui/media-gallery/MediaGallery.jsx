import './media-gallery.css';

/**
 * @param {{
 *   items: { src: string, name: string, width?: number, height?: number, isLogo?: boolean }[],
 *   download?: boolean,
 * }} props
 */
export function MediaGallery({ items, download = false }) {
  return (
    <ul className="media-gallery">
      {items.map(({ src, name, width, height, isLogo }) => (
        <li key={src}>
          <a
            href={src}
            target={download ? undefined : '_blank'}
            rel={download ? undefined : 'noopener'}
            download={download || undefined}
          >
            <div
              className={
                isLogo
                  ? 'media-gallery__preview media-gallery__preview--logo'
                  : 'media-gallery__preview'
              }
            >
              <img
                src={src}
                width={width}
                height={height}
                alt=""
                loading="lazy"
                onError={(event) => {
                  event.currentTarget.hidden = true;
                }}
              />
            </div>
            <span className="media-gallery__caption">
              {name}
              <span aria-hidden="true">{download ? '↓' : '↗'}</span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}
