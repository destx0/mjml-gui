/**
 * What Studio's code has in common with the project's code view: errors on
 * their line as you type (Velocity, tags, entities, links and images, CSS),
 * what breaks in which inbox, coloured tag pairs, and completions from the
 * email itself, its test data and the images. The counts sit under the code.
 */
import type { Editor } from 'grapesjs';
import type { CodePaneHandle } from '../../codeEditor/codePane';
import type { Diagnostic } from '../../codeEditor/diagnostics';
import type { CompletionContext } from '../../codeEditor/completions';
import { cssIndex, ruleSource } from '../../codeEditor/cssClasses';
import { ErrorLensHandle, attachErrorLens } from '../../codeEditor/errorLens';
import { checkHtml, strayBrackets } from '../../codeEditor/htmlChecks';
import { setCompletionContext } from '../../codeEditor/mahLanguage';
import { outlookCommentDiagnostics } from '../../codeEditor/outlookComments';
import { createProblemsButton } from '../../codeEditor/problemsButton';
import { closeProblemsList } from '../../codeEditor/problemsList';
import { enableTagColorizer } from '../../codeEditor/tagColorizer';
import { velocityWarnings } from '../../codeEditor/vmBlocks';
import { velocityFixDiagnostics, withoutFixable } from '../../codeEditor/velocityFixes';
import { createVelocityFixesButton } from '../../codeEditor/velocityFixesButton';
import { linkDiagnostics } from '../../compat/linkChecks';
import { isRuleOff } from '../../compat/lintConfig';
import { CompatEditorHandle, attachCompat, cmdCompatGuide } from '../../compat/monaco';
import { onCompatSettings } from '../../compat/settings';
import { htmlQuality } from '../../compat/sourceQuality';
import { COMPAT_NAME, ensureCompatStyles, issueCounts, openCompatPopover } from '../../compat/ui';
import { CLS } from './types';

export interface CodeChecksDeps {
  editor: Editor;
  getCode: () => CodePaneHandle;
  /** Names the open email's test data gives (`$name`), and what gives them. */
  variables: () => { token: string; detail: string }[];
  /** Images it can use (`cid:logo`). */
  images: () => string[];
  /** `#parse` and `#include` of a file that isn't there. */
  includes: (src: string) => Diagnostic[];
  say: (message: string, level?: '' | 'ok' | 'error') => void;
}

const HEX = /#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi;

/** What an email's own text offers: its classes, colours and variables. */
export function sourceContext(src: string): CompletionContext {
  const index = cssIndex(src);
  const classes = new Map<string, string | undefined>();
  index.selectorClasses.forEach((c) => classes.has(c.name) || classes.set(c.name, ruleSource(src, c.rule).replace(/\s+/g, ' ').slice(0, 90)));
  index.uses.forEach((u) => classes.has(u.name) || classes.set(u.name, undefined));
  const colors = Array.from(new Set((src.match(HEX) || []).map((c) => c.toLowerCase())));
  return {
    classes: Array.from(classes, ([name, summary]) => ({ name, summary })),
    colors: colors.map((value) => ({ name: value, value })),
  };
}

export function createCodeChecks({ editor, getCode, variables, images, includes, say }: CodeChecksDeps) {
  ensureCompatStyles();
  let monaco: any = null;
  let compat: CompatEditorHandle | null = null;
  let lens: ErrorLensHandle | null = null;
  const showInput = () => {
    const code = getCode();
    if (code.getMode() === 'output') code.setMode('input');
  };

  const compatButton = document.createElement('button');
  compatButton.type = 'button';
  compatButton.className = `${CLS}-st-btn`;
  compatButton.title = `${COMPAT_NAME}: what breaks in which inbox. Click for filters.`;
  compatButton.hidden = true;
  const paintCompat = () => compatButton.replaceChildren(issueCounts(compat?.issues() ?? []));
  compatButton.addEventListener('click', () =>
    openCompatPopover(compatButton, {
      issues: () => compat?.issues() ?? [],
      reveal: (issue) => {
        showInput();
        compat?.reveal(issue);
      },
      openGuide: (slug) => editor.runCommand(cmdCompatGuide, { slug }),
    }),
  );
  const offSettings = onCompatSettings(paintCompat);
  const problems = createProblemsButton({ lens: () => lens, monaco: () => monaco, focusCode: () => getCode().focus(), before: showInput });

  let input: any = null;
  const emailModel = () => {
    const model = input?.getModel?.();
    return isEmail(model) ? model : null;
  };
  const rangeOf = (model: any, f: { start: number; end: number }) => {
    const [a, b] = [model.getPositionAt(f.start), model.getPositionAt(f.end)];
    return new monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column);
  };
  const fixes = createVelocityFixesButton({
    source: () => emailModel()?.getValue() ?? '',
    apply(list) {
      const model = emailModel();
      if (!model) return;
      input.pushUndoStop();
      input.executeEdits('velocity-fixes', list.map((f) => ({ range: rangeOf(model, f), text: f.text })));
      input.pushUndoStop();
      paintFixes();
    },
    reveal(f) {
      const model = emailModel();
      if (!model) return;
      const range = rangeOf(model, f);
      input.setSelection(range);
      input.revealRangeInCenterIfOutsideViewport(range);
    },
    focusCode: () => getCode().focus(),
    before: showInput,
    say: (message) => say(message, 'ok'),
  });
  const paintFixes = () => fixes.paint(!!emailModel());
  /** The counts of the code: what can be fixed, and what is wrong. */
  const problemsSlot = document.createElement('span');
  problemsSlot.className = 'mjml-vfix-slot';
  problemsSlot.append(fixes.el, problems.el);

  /** Test data (XML) and the image map (JSON) aren't sent. */
  const isEmail = (model: any): boolean => model?.getLanguageId?.() === 'html';
  const complete = (model: any) => (): CompletionContext => {
    const src: string = model.getValue();
    return { ...sourceContext(src), variables: variables(), images: images() };
  };

  return {
    compatButton,
    problemsButton: problemsSlot,
    fixVelocity: () => fixes.toggle(),
    showProblems: () => problems.el.click(),
    /** The code pane's input editor is ready; it calls the result when it goes. */
    attach(m: any, inputEditor: any): () => void {
      monaco = m;
      input = inputEditor;
      let soon: ReturnType<typeof setTimeout> | undefined;
      const typed = inputEditor.onDidChangeModelContent?.(() => {
        clearTimeout(soon);
        soon = setTimeout(paintFixes, 400);
      });
      let offColors: () => void = () => undefined;
      /** Each file has its own model: the lens and the colours are its. */
      const follow = () => {
        closeProblemsList();
        fixes.dispose();
        paintFixes();
        lens?.dispose();
        lens = null;
        offColors();
        offColors = () => undefined;
        const model = inputEditor.getModel?.();
        const on = isEmail(model);
        problems.el.hidden = !on;
        if (!on) return;
        setCompletionContext(model, complete(model));
        offColors = enableTagColorizer(monaco, inputEditor);
        const off = (rule: string) => isRuleOff(editor, rule);
        lens = attachErrorLens(monaco, inputEditor, {
          validate: (src) => withoutFixable(src, checkHtml(src)),
          extra: (src) => [...velocityFixDiagnostics(src), ...velocityWarnings(src), ...includes(src), ...outlookCommentDiagnostics(src, off), ...strayBrackets(src, off), ...linkDiagnostics(src, off), ...htmlQuality(src, off)],
          // The gutter is for bookmarks.
          glyphs: false,
          source: 'HTML',
          onChange: problems.paint,
        });
        problems.paint(lens.counts());
      };
      const sub = inputEditor.onDidChangeModel?.(follow);
      follow();
      const checks = attachCompat(editor, monaco, inputEditor, {
        format: (model) => (isEmail(model) ? 'html' : null),
        onUpdate: () => {
          const model = inputEditor.getModel?.();
          compatButton.hidden = !isEmail(model) || !model.getValueLength();
          paintCompat();
        },
      });
      compat = checks;
      return () => {
        sub?.dispose?.();
        typed?.dispose?.();
        clearTimeout(soon);
        input = null;
        paintFixes();
        offColors();
        lens?.dispose();
        lens = null;
        checks.dispose();
        compat = null;
      };
    },
    dispose() {
      fixes.dispose();
      closeProblemsList();
      offSettings();
    },
  };
}
