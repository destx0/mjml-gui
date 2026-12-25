/** The built app carries a slimmed copy of DevTools: what an edit in Styles loads has to be in it. */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { copyDevtools } from '../../tools/vite-slim.mjs';

test('the slim DevTools has what Styles loads for an edit and trims unused panels/strings', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'mah-devtools-'));
  try {
    copyDevtools(path.resolve('node_modules/chii/public/front_end'), out);
    // CodeMirror's CSS highlighter, by import().
    expect(fs.existsSync(path.join(out, 'third_party/codemirror.next/chunk/legacy.js'))).toBe(true);
    expect(fs.existsSync(path.join(out, 'panels/sources/sources.js'))).toBe(false);
    // Stubbed heavy modules don't pull in their subtrees (e.g. layer_viewer, flamechart).
    expect(fs.existsSync(path.join(out, 'panels/layer_viewer/layer_viewer.js'))).toBe(false);
    expect(fs.readFileSync(path.join(out, 'panels/timeline/timeline.js'), 'utf8')).toContain('LoadTimelineHandler');
    expect(fs.readFileSync(path.join(out, 'models/javascript_metadata/javascript_metadata.js'), 'utf8')).toContain('DOMPinnedProperties');
    // Filtered locale keeps Elements strings and drops unused panels' strings.
    const locale = JSON.parse(fs.readFileSync(path.join(out, 'core/i18n/locales/en-US.json'), 'utf8'));
    const keys = Object.keys(locale);
    expect(keys.some((k) => k.startsWith('panels/elements/'))).toBe(true);
    expect(keys.some((k) => k.startsWith('panels/timeline/'))).toBe(false);
    expect(keys.length).toBeLessThan(2500);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});
