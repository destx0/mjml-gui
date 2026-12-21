import { describe, expect, test, vi } from 'vitest';
import { flushSync } from 'svelte';
import { mountComponent } from '../../src/ui/kit/mount';
import AppHeader from '../../src/ui/kit/AppHeader.svelte';
import Segmented from '../../src/ui/kit/Segmented.svelte';

describe('UI kit', () => {
  test('the shared header: wordmark, title, menu and close', () => {
    const onClose = vi.fn();
    const onMenu = vi.fn();
    const m = mountComponent(AppHeader, { title: 'Settings', onClose, onMenu, onHome: () => undefined });
    const header = document.body.querySelector('header')!;
    expect(header.querySelector('h1')!.textContent).toBe('Settings');
    expect(header.querySelector('[aria-label="mahMail"]')).toBeTruthy();
    header.querySelector<HTMLButtonElement>('[aria-label="Pages and shortcuts"]')!.click();
    expect(onMenu).toHaveBeenCalled();
    header.querySelector<HTMLButtonElement>('[aria-label="Close (Esc)"]')!.click();
    expect(onClose).toHaveBeenCalled();
    m.destroy();
    flushSync();
    expect(document.body.querySelector('header')).toBeNull();
  });

  test('segmented control reports the picked value', () => {
    const onchange = vi.fn();
    const m = mountComponent(Segmented, { options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }], value: 'a', onchange, label: 'Pick' });
    const b = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="radio"]')).find((x) => x.textContent === 'B')!;
    b.click();
    expect(onchange).toHaveBeenCalledWith('b');
    m.destroy();
  });
});
