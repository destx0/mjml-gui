/** The Checks window: which export checks run, and the project's own. */
import { flushSync } from 'svelte';
import LintRules from '../../src/compat/LintRules.svelte';
import { allRules } from '../../src/compat/lintRules';
import type { LintConfig } from '../../src/compat/lintConfig';
import { mountComponent } from '../../src/ui/kit/mount';

const open = (given: LintConfig) => {
  const host = document.body.appendChild(document.createElement('div'));
  const saved: LintConfig[] = [];
  const view = mountComponent(LintRules, { groups: allRules(), ...given, save: (next: LintConfig) => void saved.push(next) }, host);
  const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent!.trim() === text || b.getAttribute('aria-label') === text)!;
  const type = (el: HTMLInputElement, text: string) => {
    el.value = text;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
  };
  const submit = () => host.querySelector('form')!.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true }));
  return { host, saved, button, type, submit, rules: () => [...host.querySelectorAll<HTMLElement>('[data-rule]')], close: () => (view.destroy(), host.remove()) };
};

test('every check once, those turned off without a tick', () => {
  const { host, close } = open({ off: ['size'], custom: [] });
  const boxes = [...host.querySelectorAll<HTMLInputElement>('[data-check]')];
  expect(new Set(boxes.map((b) => b.dataset.check)).size).toBe(boxes.length);
  expect(boxes.filter((b) => !b.checked).map((b) => b.dataset.check)).toEqual(['size']);
  close();
});

test('turning one off, adding and removing one of its own', async () => {
  const w = open({ off: [], custom: [{ id: 'old', pattern: 'x', message: 'Old', level: 'info', scope: 'html' }] });
  w.host.querySelector<HTMLInputElement>('[data-check="preheader"]')!.click();
  w.button('Add a check').click();
  await new Promise((r) => setTimeout(r));
  const [message, pattern] = w.rules()[1].querySelectorAll('input');
  expect(document.activeElement).toBe(message);
  w.type(message, 'Placeholder text left in');
  // One that can't work isn't saved.
  w.type(pattern, 'lorem (');
  expect(pattern.getAttribute('aria-invalid')).toBe('true');
  w.submit();
  expect(w.saved).toEqual([]);
  w.type(pattern, 'lorem ipsum');
  w.rules()[0].querySelector<HTMLButtonElement>('[aria-label="Remove this check"]')!.click();
  flushSync();
  w.submit();
  expect(w.saved).toEqual([{ off: ['preheader'], custom: [{ id: 'Placeholder text left in', pattern: 'lorem ipsum', message: 'Placeholder text left in', level: 'warn', scope: 'text' }] }]);
  w.close();
});
