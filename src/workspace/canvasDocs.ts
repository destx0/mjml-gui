/** Files on the canvas of the email editor, for the session (`canvasBridge.ts`). */
import { closeMah, ensureSassForSource, loadMahSource, updateMahFiles } from '../mah/editor';
import { boardSource } from '../ui/variants/source';
import { provideCanvasDocs } from './canvasBridge';
import { evictParkedMah, parkCurrentMah, renameParkedMah, tryAdoptMah } from './views/mahPark';

provideCanvasDocs({
  async load(editor, file) {
    await ensureSassForSource(file);
    loadMahSource(editor, file);
  },
  clear(editor) {
    closeMah(editor);
    editor.select(undefined as never);
    editor.Components.getWrapper()?.set('content', '');
    editor.setComponents('');
  },
  updateFiles: updateMahFiles,
  board: boardSource,
  park: parkCurrentMah,
  adopt: tryAdoptMah,
  evict: evictParkedMah,
  renameParked: renameParkedMah,
});
