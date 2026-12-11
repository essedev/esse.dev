/**
 * Which shot is on air. Today none is chosen and the director runs its loop. This is the seam
 * for a camera that follows the navigation (flag `navigation`): with it on, `shotForPage`
 * names the shot of the section being read and the director holds it.
 */
import type { ShotName } from './camera';

/** The shot to hold on this page, or null for the loop. */
export function shotForPage(): ShotName | null {
	return null;
}
