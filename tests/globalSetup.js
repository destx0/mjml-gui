import { buildGitEngine } from '../tools/build-git-engine.mjs';

/** Once before the tests: what the local daemon runs of the app's own code. */
export const setup = async () => void (await buildGitEngine());
