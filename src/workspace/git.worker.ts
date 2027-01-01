/** Git off the page's thread: reading packs, hashing files and merging don't hold up typing. Asked by `git.ts`. */
import { createGitServer, type GitRequest } from './gitServer';

const serve = createGitServer((msg) => postMessage(msg));
addEventListener('message', (ev: MessageEvent<GitRequest>) => serve(ev.data));
/** It loaded and runs: see `gitClient.ts`. */
postMessage('ready');
