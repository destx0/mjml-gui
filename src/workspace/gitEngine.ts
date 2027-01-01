/**
 * Git for the app's own server: bundled as one file (tools/build-git-engine.mjs)
 * that tools/daemon/git/worker.js gives Node's files, and the computer's own
 * Git where there is one.
 */
export { isoGit, openRepoOn } from './gitRepo';
