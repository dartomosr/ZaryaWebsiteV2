import { MediaPicker } from '../../../shared/media/index.js';

/** @param {import('@zarya/ui').StaffContext} access */
export function MediaPage(access) {
  return <MediaPicker deny={access.deny} />;
}
