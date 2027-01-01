/** Emails and stylesheets compile here, Dart Sass with them: off the page's thread. Asked by `compiler.ts`. */
import { serveWorker } from '../core/workerServer';
import { createCompileServer } from './compileServer';

serveWorker(createCompileServer);
