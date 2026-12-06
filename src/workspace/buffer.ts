/** isomorphic-git expects Node's `Buffer` as a global; browsers don't have it. */
import { Buffer } from 'buffer';

const g = globalThis as any;
if (!g.Buffer) g.Buffer = Buffer;
