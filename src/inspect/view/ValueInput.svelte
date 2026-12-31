<!--
  A property or a value, typed where it stands. Suggestions as you type, ↑ ↓
  for a number (Shift tens, Alt finer), Enter or Tab to keep, Esc to leave it.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { numberAt, scrubInput } from '../../core/scrubInput';
  import { round } from '../../core/math';
  import type { Offer } from '../suggest';
  import Offers from './Offers.svelte';

  type Props = {
    value: string;
    label: string;
    title?: string;
    placeholder?: string;
    readonly?: boolean;
    /** `typed` undefined: asked for without typing. */
    offers?: (typed: string | undefined) => Offer[];
    /** The first suggestion is what Enter takes, as for a name. */
    eager?: boolean;
    /** Numbers change by dragging and with the arrow keys. */
    numbers?: boolean;
    class?: string;
    /** `:` in a name, `;` in a value: on to the next. */
    ends?: string;
    commit: (text: string, by: 'enter' | 'tab' | 'blur') => unknown;
    preview?: (text: string | null) => void;
    /** Pasted as a whole: true when it was taken. */
    pasted?: (text: string) => boolean;
    /** On from here, and there is no field after it. */
    last?: () => void;
    el?: HTMLInputElement;
  };
  let { value, label, title, placeholder = '', readonly = false, offers, eager = false, numbers = false, class: cls = '', ends, commit, preview, pasted, last, el = $bindable() }: Props = $props();

  let editing = $state(false);
  // What was typed stands until the new value is in.
  let shown = $derived(value);
  let list = $state.raw<Offer[]>([]);
  let at = $state(-1);
  let from = '';
  const id = $props.id();

  const offer = (typed: string | undefined) => {
    list = offers?.(typed) ?? [];
    const q = (typed ?? '').trim().toLowerCase();
    at = list.length && (eager || (q && !/^[-\d.]/.test(q) && list[0].text.toLowerCase().startsWith(q))) ? 0 : -1;
  };
  const shut = () => ((list = []), (at = -1));

  function keep(by: 'enter' | 'tab' | 'blur') {
    if (!editing) return;
    editing = false;
    const text = (by !== 'blur' && at >= 0 && list[at] ? list[at].text : shown).trim();
    shut();
    shown = text || value;
    preview?.(null);
    if (text !== from || !text) void written(commit(text, by));
  }
  /** It may not have been: then what is in the code is shown again. */
  async function written(done: unknown) {
    await done;
    await tick();
    if (!editing) shown = value;
  }
  async function take(o: Offer) {
    shown = o.text;
    shut();
    el?.focus();
    await tick();
    next();
  }
  function beside(by: 1 | -1): HTMLInputElement | undefined {
    const root = el?.closest('[data-fields]');
    const all = root ? [...root.querySelectorAll<HTMLInputElement>('input[data-field]:not([readonly])')] : [];
    return all[all.indexOf(el!) + by];
  }
  /** On to the next field. */
  function next() {
    const to = beside(1);
    keep('enter');
    if (to) return to.focus();
    el?.blur();
    last?.();
  }
  function nudge(e: KeyboardEvent): boolean {
    if (!numbers || !el) return false;
    const n = numberAt(shown, el.selectionStart ?? 0);
    if (!n) return false;
    const base = /em$/i.test(n.unit) || !n.unit && !Number.isInteger(n.num) ? 0.1 : 1;
    const by = base * (e.shiftKey ? 10 : e.altKey ? 0.1 : 1) * (e.key === 'ArrowUp' ? 1 : -1);
    const num = String(round(n.num + by, Math.min(1, Math.abs(by))));
    shown = shown.slice(0, n.start) + num + shown.slice(n.end);
    preview?.(shown);
    void tick().then(() => el?.setSelectionRange(n.start, n.start + num.length));
    return true;
  }
  function onkeydown(e: KeyboardEvent) {
    if (e.isComposing || readonly) return;
    const used = () => (e.preventDefault(), e.stopPropagation());
    if (e.key === 'Enter') {
      used();
      return next();
    }
    if (e.key === 'Tab') {
      // Past the swatches between them; out of the rule as the browser does it.
      const to = beside(e.shiftKey ? -1 : 1);
      const more = !e.shiftKey && !to && shown.trim() && last;
      if (!to && !more) return keep('tab');
      used();
      if (!e.shiftKey) return next();
      keep('tab');
      return to?.focus();
    }
    if (e.key === 'Escape') {
      used();
      if (list.length) return shut();
      shown = value;
      editing = false;
      preview?.(null);
      el?.blur();
      return;
    }
    if (ends && e.key === ends && shown.trim() && !(ends === ';' && /\([^)]*$/.test(shown.slice(0, el?.selectionStart ?? 0)))) {
      used();
      return next();
    }
    if (e.key === ' ' && e.ctrlKey) {
      used();
      return offer(undefined);
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      used();
      if (!list.length && nudge(e)) return;
      if (!list.length) return offer(undefined);
      const n = list.length;
      at = e.key === 'ArrowDown' ? (at + 1) % n : (at - 1 + n) % n;
      preview?.(list[at].text);
    }
  }
</script>

<input
  bind:this={el}
  bind:value={shown}
  {readonly}
  {placeholder}
  {title}
  type="text"
  data-field
  data-row-menu={editing ? undefined : ''}
  autocomplete="off"
  spellcheck="false"
  size={Math.max(1, (shown || placeholder).length)}
  aria-label={label}
  role={offers ? 'combobox' : undefined}
  aria-expanded={offers ? list.length > 0 : undefined}
  aria-controls={offers ? id : undefined}
  aria-activedescendant={at >= 0 ? `${id}-${at}` : undefined}
  class={['insp-field', numbers && !readonly && numberAt(shown) && 'is-number', cls]}
  {@attach (input: HTMLInputElement) =>
    numbers && !readonly
      ? scrubInput(input, {
          write: (text, o) => {
            shown = text;
            if (o?.transient) preview?.(text);
            else {
              preview?.(null);
              if (text !== value) void written(commit(text, 'enter'));
            }
          },
          skip: () => readonly,
        })
      : undefined}
  onmousedown={(e) => e.button === 2 && !editing && e.preventDefault()}
  onclick={() => !editing && !readonly && el?.focus()}
  onfocus={() => {
    if (readonly) return;
    editing = true;
    from = value;
    // Typing another value leaves what it had to win from.
    el?.setSelectionRange(0, shown.replace(/\s*!important\s*$/i, '').length);
  }}
  oninput={() => {
    if (!editing) return;
    offer(shown);
    preview?.(shown);
  }}
  onpaste={(e) => {
    const text = e.clipboardData?.getData('text/plain') ?? '';
    if (!pasted || !/[:;]/.test(text) || !pasted(text)) return;
    e.preventDefault();
    editing = false;
    shown = value;
    preview?.(null);
    shut();
  }}
  onblur={() => keep('blur')}
  {onkeydown} />
{#if list.length && el}
  <Offers {id} {list} {at} anchor={el} take={(o) => void take(o)} over={(i) => (at = i)} />
{/if}
