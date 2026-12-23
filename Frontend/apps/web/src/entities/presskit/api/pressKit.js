// Модуль pressKit.js — операции раздела api.
import {
  fetchPublicationJson,
  isRecord,
  isText,
  LOAD_ERROR,
  readCoverUrl,
  readPublicationJson,
} from '../../../shared/api/publication.js';
import { apiBaseUrl } from '../../../shared/config/index.js';

// readOptionalUrl — считывает Optional Url.
// Вход: value — проверяемое значение; base — Base.
// Результат: результат операции readOptionalUrl.
/**
 * @param {unknown} value
 * @param {URL} base
 */
function readOptionalUrl(value, base) {
  if (!isText(value)) {
    return null;
  }
  try {
    return readCoverUrl(value, base);
  } catch {
    return null;
  }
}

// getPressKit — получает Press Kit.
// Вход: signal — сигнал отмены загрузки.
// Результат: Promise — объект с полями description, title, genre, releaseStatus, platforms, logoUrl, images, trailerUrl, zipUrl, pressEmail, socialUrls.
/** @param {AbortSignal} signal */
export async function getPressKit(signal) {
  const url = new URL('presskit', apiBaseUrl());
  const response = await fetchPublicationJson(url, signal);
  if (response.status === 404) {
    return null;
  }
  const result = await readPublicationJson(response);
  if (
    !isRecord(result) ||
    !isRecord(result.content) ||
    !Array.isArray(result.media)
  ) {
    throw new Error(LOAD_ERROR);
  }
  const { content, media, zipUrl } = result;
  const mediaUrls = new Map(
    media
      .filter(isRecord)
      .map((item) => [item.id, readOptionalUrl(item.url, url)]),
  );
  const artIds = Array.isArray(content.artMediaIds) ? content.artMediaIds : [];
  const screenshotIds = Array.isArray(content.screenshotMediaIds)
    ? content.screenshotMediaIds
    : [];
  const mediaGroups = [
    { ids: artIds, category: 'Концепты', label: 'Концепт-арт' },
    { ids: screenshotIds, category: 'Скриншоты', label: 'Кадр прототипа' },
  ];
  const seen = new Set();
  const images = mediaGroups.flatMap(({ ids, label, category }) => {
    const sources = [...new Set(ids)]
      .map((id) => mediaUrls.get(id))
      .filter((src) => src != null);
    return sources.flatMap((src, index) => {
      if (seen.has(src)) {
        return [];
      }
      seen.add(src);
      return [
        {
          src,
          category,
          name: sources.length === 1 ? label : label + ' ' + (index + 1),
        },
      ];
    });
  });
  const socials = Array.isArray(content.socialUrls) ? content.socialUrls : [];
  const socialUrls = [
    ...new Set(socials.map((src) => readOptionalUrl(src, url))),
  ].filter((src) => src !== null);
  let pressEmail;
  if (
    typeof content.pressEmail === 'string' &&
    /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(content.pressEmail)
  ) {
    pressEmail = content.pressEmail;
  } else {
    pressEmail = null;
  }

  return {
    description: isText(content.longDescription)
      ? content.longDescription
      : null,
    title: isText(content.gameTitle) ? content.gameTitle : null,
    genre: isText(content.genre) ? content.genre : null,
    releaseStatus: isText(content.releaseStatus) ? content.releaseStatus : null,
    platforms: Array.isArray(content.platforms)
      ? content.platforms.filter(isText)
      : [],
    logoUrl: mediaUrls.get(content.logoMediaId) ?? null,
    images,
    trailerUrl: readOptionalUrl(content.trailerUrl, url),
    zipUrl: readOptionalUrl(zipUrl, url),
    pressEmail,
    socialUrls,
  };
}
