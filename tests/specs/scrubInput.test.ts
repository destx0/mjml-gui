import { numberAt, scrubInput } from '../../src/core/scrubInput';
import mountTooltips from '../../src/ui/tooltip';

const at = (type: string, clientX: number, o: PointerEventInit = {}) => new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerId: 1, clientX, ...o });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('numbers in plain inputs', () => {
  test('which number of a text is meant', () => {
    expect(numberAt('8px 12px', 5)).toMatchObject({ num: 12, start: 4, end: 6 });
    expect(numberAt('8px 12px', 2)).toMatchObject({ num: 8 });
    expect(numberAt('1px solid #336699', 14)).toMatchObject({ num: 1 });
    expect(numberAt('-0.5em')).toMatchObject({ num: -0.5, unit: 'em' });
    for (const text of ['#336699', 'img-2.png', '$gap', 'calc(1px + 2px)', 'auto', '']) expect(numberAt(text)).toBeUndefined();
  });

  test('dragged: said as it goes, kept once at the end; Esc puts it back', () => {
    const input = document.body.appendChild(document.createElement('input'));
    input.value = '10';
    const said: string[] = [];
    for (const type of ['input', 'change']) input.addEventListener(type, () => said.push(`${type} ${input.value}`));
    const stop = scrubInput(input, { min: 0, max: 12 });
    input.dispatchEvent(at('pointerdown', 100));
    for (const x of [103, 105, 150]) window.dispatchEvent(at('pointermove', x));
    window.dispatchEvent(at('pointerup', 150));
    expect(said).toEqual(['input 11', 'input 12', 'input 12', 'change 12']);
    input.dispatchEvent(at('pointerdown', 100));
    window.dispatchEvent(at('pointermove', 90));
    expect(input.value).not.toBe('12');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(input.value).toBe('12');
    stop();
    input.remove();
  });
});

test('a tooltip waits for the pointer to rest, and stays away from what is being used', async () => {
  mountTooltips();
  const btn = document.body.appendChild(document.createElement('button'));
  btn.title = 'Explained';
  const shown = () => document.getElementById('mj-tip')!.hasAttribute('data-show');
  btn.dispatchEvent(at('pointerover', 5));
  await wait(1100);
  // Drawn under a pointer that didn't move.
  expect(shown()).toBe(false);
  btn.dispatchEvent(at('pointermove', 6));
  await wait(600);
  expect(shown()).toBe(false);
  await wait(500);
  expect(shown()).toBe(true);
  btn.dispatchEvent(at('pointerdown', 6));
  btn.dispatchEvent(at('pointermove', 7));
  await wait(1100);
  expect(shown()).toBe(false);
  btn.remove();
});

describe('a click is for typing', () => {
  const field = (value: string) => {
    const handle = document.body.appendChild(document.createElement('div'));
    const input = handle.appendChild(document.createElement('input'));
    input.value = value;
    return { handle, input, stop: scrubInput(input, { handle, min: 0 }) };
  };
  const press = (on: Element, ...xs: number[]) => {
    on.dispatchEvent(at('pointerdown', 100));
    for (const x of xs) window.dispatchEvent(at('pointermove', x));
    window.dispatchEvent(at('pointerup', xs.at(-1) ?? 100));
  };

  test('on the number or beside it, with a steady hand or not: the whole number is selected', () => {
    for (const xs of [[], [101], [103]]) {
      const { handle, input, stop } = field('24');
      press(xs.length ? input : handle, ...xs);
      expect(document.activeElement, String(xs)).toBe(input);
      expect([input.value, input.selectionStart, input.selectionEnd]).toEqual(['24', 0, 2]);
      stop();
      handle.remove();
    }
  });

  test('not after a drag; in an empty field either way', () => {
    const a = field('24');
    press(a.input, 120);
    expect(a.input.value).not.toBe('24');
    expect(document.activeElement).not.toBe(a.input);
    const b = field('');
    press(b.input, 120);
    expect(document.activeElement).toBe(b.input);
    for (const f of [a, b]) (f.stop(), f.handle.remove());
  });
});
