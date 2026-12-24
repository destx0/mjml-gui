/** The built app carries a slimmed copy of DevTools: what an edit in Styles loads has to be in it. */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { copyDevtools } from '../../tools/vite-slim.mjs';

test('the slim DevTools has what Styles loads for an edit', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'mah-devtools-'));
  try {
    copyDevtools(path.resolve('node_modules/chii/public/front_end'), out);
    // CodeMirror's CSS highlighter, by import().
    expect(fs.existsSync(path.join(out, 'third_party/codemirror.next/chunk/legacy.js'))).toBe(true);
    expect(fs.existsSync(path.join(out, 'panels/sources/sources.js'))).toBe(false);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});
