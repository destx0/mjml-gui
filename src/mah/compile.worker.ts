/** Emails compile here, off the page's thread. Asked by `compiler.ts`. */
import { serveWorker } from '../core/workerServer';
import { createCompileServer } from './compileServer';

serveWorker(createCompileServer);
