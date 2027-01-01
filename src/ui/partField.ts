/** A click in a component shows, in the Design panel, the setting that what was clicked stands for. */
import type { Editor } from 'grapesjs';
import { T } from '../mah/editor/convert';
import type { CanvasPick } from '../mah/editor/deepSelect';
import { evShowField, propsOfPart } from '../mah/editor/propOfPart';
import { isMahActive } from '../mah/editor/state';
import { getShell } from './shellRef';
import { showField } from './showField';

export default function loadPartField(editor: Editor): void {
  editor.on(evShowField, (attr: string) => void showField(editor, attr));
  editor.on('canvas:pick', ({ model, event }: CanvasPick) => {
    if (!event || event.ctrlKey || event.metaKey || event.shiftKey || !isMahActive(editor)) return;
    // After it is selected.
    setTimeout(() => {
      const shell = getShell(editor);
      const [use, more] = (shell && editor.getSelectedAll()) || [];
      if (!use || more || use === model || use.get('type') !== T.include || !shell!.isRightOpen() || shell!.getRightTab() !== 'design') return;
      const [name] = propsOfPart(model, use);
      if (name) void showField(editor, name, { focus: false });
    });
  });
}
