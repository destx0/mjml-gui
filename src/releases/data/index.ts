/**
 * Every release, newest first. A new version goes on top of the first era's
 * file; a new stretch of work gets a file and a place here.
 */
import type { Era, Release } from '../types';
import { beginnings } from './early-editor';
import { mah } from './early-mah';
import { studio } from './early-studio';
import { workshop } from './v1-0-9-to-1-14';
import { foundations } from './v1-15-to-1-28';
import { dragging } from './v1-29-to-1-43';
import { letters } from './v1-44-to-1-59';
import { precision } from './v1-60-to-1-74';
import { folders } from './v1-100-to-2-0';

export const ERAS: Era[] = [folders, precision, letters, dragging, foundations, workshop, studio, mah, beginnings];
export const RELEASES: Release[] = ERAS.flatMap((e) => e.releases);
