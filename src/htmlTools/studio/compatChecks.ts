/**
 * Compatibility in Studio's code: what breaks in which inbox, marked on its
 * line as you type (as in the .mah code view), with the counts under the code.
 * Click them for the inboxes checked, the list, and Off.
 */
import type { Editor } from 'grapesjs';
import { attachLineLens } from '../../codeEditor/lineLens';
import { CompatEditorHandle, LINKS_OWNER, attachCompat, cmdCompatGuide } from '../../compat/monaco';
import { onCompatSettings } from '../../compat/settings';
import { COMPAT_NAME, ensureCompatStyles, issueCounts, openCompatPopover } from '../../compat/ui';
import type { CodePaneHandle } from '../codePane';
import { CLS } from './types';

export interface CompatChecksDeps {
  editor: Editor;
  getCode: () => CodePaneHandle;
}

export function createCompatChecks({ editor, getCode }: CompatChecksDeps) {
  ensureCompatStyles();
  let compat: CompatEditorHandle | null = null;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `${CLS}-st-btn`;
  button.title = `${COMPAT_NAME}: what breaks in which inbox. Click for filters.`;
  button.hidden = true;
  const paint = () => button.replaceChildren(issueCounts(compat?.issues() ?? []));
  button.addEventListener('click', () =>
    openCompatPopover(button, {
      issues: () => compat?.issues() ?? [],
      reveal: (issue) => {
        const code = getCode();
        if (code.getMode() === 'output') code.setMode('input');
        compat?.reveal(issue);
      },
      openGuide: (slug) => editor.runCommand(cmdCompatGuide, { slug }),
    }),
  );
  const offSettings = onCompatSettings(paint);

  return {
    button,
    /** The code pane's input editor is ready; it calls the result when it goes. */
    attach(monaco: any, inputEditor: any): () => void {
      // Test data (XML) and the image map (JSON) aren't sent.
      const isEmail = (model: any) => model?.getLanguageId?.() === 'html';
      // The gutter is for bookmarks: no icons there.
      const lens = attachLineLens(monaco, inputEditor, { glyphs: false, keep: (m) => m.owner === 'email-compat' || m.owner === LINKS_OWNER });
      const checks = attachCompat(editor, monaco, inputEditor, {
        links: true,
        format: (model) => (isEmail(model) ? 'html' : null),
        onUpdate: () => {
          const model = inputEditor.getModel?.();
          button.hidden = !isEmail(model) || !model.getValueLength();
          paint();
        },
      });
      compat = checks;
      return () => {
        lens.dispose();
        checks.dispose();
        compat = null;
      };
    },
    dispose() {
      offSettings();
    },
  };
}
