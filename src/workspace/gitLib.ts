/** isomorphic-git, and the `Buffer` global it expects (Node's; browsers don't have it). Loaded by gitRepo.ts on first use. */
import { Buffer } from 'buffer';
import git from 'isomorphic-git';

const g = globalThis as any;
if (!g.Buffer) g.Buffer = Buffer;

export default git;
