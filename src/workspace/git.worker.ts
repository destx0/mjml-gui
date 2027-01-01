/** Git off the page's thread: reading packs, hashing files and merging don't hold up typing. Asked by `git.ts`. */
import { serveWorker } from '../core/workerServer';
import { createGitServer } from './gitServer';

serveWorker(createGitServer);
