/** The count of errors and warnings in a status bar; a click opens the list of them (problemsList.ts). */
import type { ErrorLensHandle, LensCounts } from './errorLens';
import { closeProblemsList, isProblemsListOpen, openProblemsList } from './problemsList';

export interface ProblemsButtonOptions {
  lens: () => ErrorLensHandle | null;
  monaco: () => any;
  focusCode: () => void;
  /** Runs before the list opens: brings the code into sight. */
  before?: () => void;
}

export function createProblemsButton({ lens, monaco, focusCode, before }: ProblemsButtonOptions) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'mjml-dock-problems';
  el.title = 'Problems in this file. Click for the list (F8 in the code: next one).';
  el.hidden = true;

  const part = (n: number, kind: 'error' | 'warning') => {
    const span = document.createElement('span');
    span.className = `mjml-dock-problems-${kind}${n ? '' : ' is-zero'}`;
    span.textContent = String(n);
    span.title = `${n} ${kind}${n === 1 ? '' : 's'}`;
    return span;
  };
  const paint = (c: LensCounts) => {
    el.replaceChildren(part(c.errors, 'error'), part(c.warnings, 'warning'));
    el.setAttribute('aria-label', `${c.errors} errors, ${c.warnings} warnings`);
  };
  el.onclick = () => {
    before?.();
    if (isProblemsListOpen()) return closeProblemsList();
    const l = lens();
    if (!l) return;
    openProblemsList(el, {
      problems: () => l.problems(),
      reveal: (p) => l.reveal(p),
      ignore: (p, scope) => l.ignore(p, scope),
      focusCode,
      subscribe: (repaint) => {
        const sub = monaco()?.editor.onDidChangeMarkers?.(() => repaint());
        return () => sub?.dispose?.();
      },
    });
  };
  return { el, paint };
}
