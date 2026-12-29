/** Studio's "Fix 3": shows the changes first, and changes nothing until told. */
import { mapErrors } from '../../src/codeEditor/diagnostics';
import { checkHtml } from '../../src/codeEditor/htmlChecks';
import { applyVelocityFixes } from '../../src/codeEditor/velocityFixes';
import { changedPart, createVelocityFixesButton } from '../../src/codeEditor/velocityFixesButton';

const BROKEN = '#if($a = 1)x#end\n#IF($b)y#end\n${ c }';
const FIXED = '#if($a == 1)x#end\n#if($b)y#end\n${c}';

function setup(text = BROKEN) {
  const said: string[] = [];
  const seen: number[] = [];
  const state = { text };
  const button = createVelocityFixesButton({
    source: () => state.text,
    apply: (fixes) => {
      state.text = applyVelocityFixes(state.text, fixes);
      button.paint(true);
    },
    reveal: (f) => seen.push(f.start),
    focusCode: () => undefined,
    say: (m) => said.push(m),
  });
  document.body.replaceChildren(button.el);
  button.paint(true);
  const pop = () => document.querySelector<HTMLElement>('[aria-label="Velocity fixes"]');
  return { button, state, said, seen, pop, rows: () => Array.from(pop()?.querySelectorAll<HTMLElement>('.mjml-probs-row') ?? []) };
}

test('counts them, lists before and after, and fixes all on request', () => {
  const s = setup();
  expect([s.button.el.hidden, s.button.el.textContent]).toEqual([false, 'Fix 3']);
  s.button.el.click();
  expect(s.state.text).toBe(BROKEN);
  expect(s.rows().map((r) => r.querySelector('.mjml-vfix-now')!.textContent)).toEqual(['#if($a == 1)', '#if($b)', '${c}']);
  expect(s.rows().map((r) => r.querySelector('.mjml-probs-meta')!.textContent)).toEqual(['Line 1', 'Line 2', 'Line 3']);
  s.rows()[1].click();
  expect(s.seen).toEqual([BROKEN.indexOf('#IF')]);
  s.pop()!.querySelector<HTMLElement>('.mjml-vfix-all')!.click();
  expect(s.state.text).toBe(FIXED);
  expect(s.pop()).toBeNull();
  expect(s.button.el.hidden).toBe(true);
  expect(s.said).toEqual(['3 Velocity mistakes fixed (Ctrl+Z undoes it)']);
});

test('fixes only one, and the list stays for the rest', () => {
  const s = setup();
  s.button.toggle();
  s.rows()[0].querySelector<HTMLElement>('button')!.click();
  expect(s.state.text).toBe('#if($a == 1)x#end\n#IF($b)y#end\n${ c }');
  expect(s.rows()).toHaveLength(2);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  expect(s.pop()).toBeNull();
});

test('nothing to fix: no button, and the command says so', () => {
  const s = setup(FIXED);
  expect(s.button.el.hidden).toBe(true);
  s.button.toggle();
  expect(s.pop()).toBeNull();
  expect(s.said).toHaveLength(1);
});

test('marks only what differs', () => {
  expect(changedPart('#if($a = 1)', '#if($a == 1)')).toEqual({ from: 8, wasTo: 8, nowTo: 9 });
  expect(changedPart('${ c }', '${c}')).toMatchObject({ from: 2 });
});

test('a fix of Velocity’s own checks reaches Ctrl+.', () => {
  const at = (src: string) => mapErrors(src, checkHtml(src)).map((d) => d.fix?.text);
  expect(at('#if(a == 1)x#end')).toEqual(['"a"']);
  // Where the bracket goes can be told only when nothing else follows.
  expect(at('#if($a == 1\n<p>x</p>\n#end')).toEqual(['#if($a == 1)']);
  expect(at('#if($a == 1 Hello\n<p>x</p>\n#end')).toEqual([undefined]);
});
