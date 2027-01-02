/**
 * One inbox drawn into a sheet: by its model, or (Classic Outlook, where a PC
 * has the worker) by Word or Outlook itself. The canvas preview and the full
 * screen both show one of these; what they say about it is read from here.
 */
import type { Editor } from 'grapesjs';
import { isDarkPreview } from '../darkMode';
import { type ClientVariant, darkWord } from './clients';
import { type Drawn, drawEmail, type Findings } from './draw';
import { type CapturedCheck, loadModels } from './models';
import { picturesOff } from './pictures';
import {
  fetchOutlookStatus, isAbort, type OutlookEngine, outlookEngine, OutlookOfflineError, type OutlookStatus, realFindings, type RealMode, type RealRender, realStatusLine,
  renderRealOutlook, setOutlookEngine, showRender,
} from './realOutlook';
import { capturedChecks, fitScale, statusOf } from './ui';

export type DrawStatus = 'loading' | 'drawing' | 'done' | 'error';

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const checksOf = (html: string, variant: ClientVariant) => capturedChecks(html, variant.client).catch((): CapturedCheck[] => []);

/** The model's version of `html` in a new layer of `sheet`, in place of what was there. Null: no longer wanted. */
export async function drawModel(sheet: HTMLElement, html: string, variant: ClientVariant, dark: boolean, isStale: () => boolean): Promise<{ layer: HTMLElement; drawn: Drawn; checks: CapturedCheck[] } | null> {
  const models = await loadModels();
  if (isStale()) return null;
  if (!html) throw new Error('The email does not compile yet');
  const layer = document.createElement('div');
  layer.className = 'mjcp-layer is-pending';
  layer.style.width = `${variant.width}px`;
  sheet.append(layer);
  const [drawn, checks] = await Promise.all([drawEmail(models, layer, html, variant, dark, isStale, { noPictures: picturesOff() }), checksOf(html, variant)]);
  if (isStale()) {
    layer.remove();
    return null;
  }
  sheet.querySelectorAll('.mjcp-layer').forEach((l) => l !== layer && l.remove());
  layer.classList.remove('is-pending');
  return { layer, drawn, checks };
}

/** `frame`: the model's iframe or the render's picture (`url`: its blob). */
interface Shown {
  layer: HTMLElement;
  frame: HTMLElement | null;
  width: number;
  url?: string;
}

export class Drawing {
  variant = $state.raw() as ClientVariant;
  status = $state<DrawStatus>('loading');
  findings = $state.raw<Findings | null>(null);
  checks = $state.raw<CapturedCheck[]>([]);
  error = $state<string | null>(null);
  /** The last draw was a real render, not the model. */
  real = $state.raw<Omit<RealRender, 'url'> | null>(null);
  engine = $state<OutlookEngine>(outlookEngine());
  worker = $state.raw<OutlookStatus | null>(null);
  /** A real render was asked for, and the worker isn't there. */
  offline = $state(false);
  busy = $state(false);
  dark = $state(false);
  noPictures = $state(false);

  readonly isOutlook = $derived(this.variant.id === 'outlook');
  readonly line = $derived(this.status === 'done' && this.real ? realStatusLine(this.real) : statusOf(this.status, this.findings, this.error));
  /** Its width, and what became of dark mode. */
  readonly meta = $derived.by(() => {
    const real = this.status === 'done' ? this.real : null;
    const light = real ? (real.mode === 'outlook' ? 'Light (the worker’s Office theme)' : 'Light (Word has no dark mode)') : darkWord(this.variant);
    return [`${this.variant.width}px`, this.dark && (real?.dark === 'on' ? 'Dark' : light), !real && this.noPictures && 'Images off'].filter(Boolean).join(' · ');
  });

  #gen = 0;
  #abort: AbortController | null = null;
  #sheet: HTMLElement | null = null;
  #room: HTMLElement | null = null;
  #shown: Shown | null = null;

  constructor(
    private readonly editor: Editor,
    variant: ClientVariant,
    private readonly html: () => Promise<string>,
    private readonly ondrawn?: () => void,
  ) {
    this.variant = variant;
    this.dark = isDarkPreview(editor);
  }

  /** The engine a real render would use now; null: the model draws. */
  get mode(): RealMode | null {
    return this.isOutlook && this.engine !== 'model' ? this.engine : null;
  }

  /** Attachments: the paper it is drawn on, and the room around it that it fits. */
  sheet = (el: HTMLElement) => void (this.#sheet = el);
  room = (el: HTMLElement) => {
    this.#room = el;
    const watch = new ResizeObserver(() => this.fit());
    watch.observe(el);
    return () => watch.disconnect();
  };

  /** Another inbox: what is there stays until the new one is drawn. */
  show(variant: ClientVariant) {
    this.variant = variant;
    this.findings = this.error = this.real = null;
    this.checks = [];
    this.offline = false;
    if (this.status !== 'loading') this.status = 'drawing';
  }

  /** False: it was drawn with that one already. */
  pick(engine: OutlookEngine): boolean {
    if (engine === this.engine) return false;
    setOutlookEngine(engine);
    this.engine = engine;
    this.offline = false;
    return true;
  }

  async askWorker(refresh = false) {
    const gen = this.#gen;
    const worker = await fetchOutlookStatus(refresh);
    if (gen === this.#gen) this.worker = worker;
  }

  /** `fresh`: a real render is made again, not taken from the cache. */
  async draw(fresh = false) {
    const gen = ++this.#gen;
    const stale = () => gen !== this.#gen;
    this.#abort?.abort();
    const abort = (this.#abort = new AbortController());
    this.engine = outlookEngine();
    this.dark = isDarkPreview(this.editor);
    this.noPictures = picturesOff();
    this.busy = true;
    if (this.status !== 'loading') this.status = 'drawing';
    const { mode } = this;
    try {
      // The worker is only asked once a real render is picked.
      if (mode) await this.askWorker();
      if (stale()) return;
      await (mode ? this.#render(mode, fresh, abort.signal, stale) : this.#model(stale));
    } catch (err) {
      if (isAbort(err) || stale()) return;
      this.status = 'error';
      this.error = message(err);
      this.real = null;
      if (mode) this.findings = null;
      if (err instanceof OutlookOfflineError) {
        await this.askWorker(true);
        if (stale()) return;
        this.offline = true;
      }
    } finally {
      if (!stale()) {
        this.busy = false;
        this.ondrawn?.();
      }
    }
  }

  async #model(stale: () => boolean) {
    const { variant } = this;
    const [html] = await Promise.all([this.html(), loadModels()]);
    if (stale() || !this.#sheet) return;
    this.status = 'drawing';
    const res = await drawModel(this.#sheet, html, variant, this.dark, stale);
    if (!res) return;
    this.#keep({ layer: res.layer, frame: res.drawn.frame, width: variant.width });
    this.real = null;
    this.offline = false;
    this.findings = res.drawn.findings;
    this.checks = res.checks;
    this.error = res.drawn.findings.error;
    this.status = res.drawn.findings.ready === 'error' ? 'error' : 'done';
  }

  /** The email goes to the Windows worker; a picture comes back. */
  async #render(mode: RealMode, fresh: boolean, signal: AbortSignal, stale: () => boolean) {
    const { variant, dark } = this;
    this.status = 'drawing';
    this.real = null;
    const checks = this.html().then((html) => (html ? checksOf(html, variant) : []), (): CapturedCheck[] => []);
    const render = await renderRealOutlook(this.editor, { mode, width: variant.width, dark, fresh }, signal);
    const shown = stale() || !this.#sheet ? null : await showRender(this.#sheet, render, variant.width, stale);
    if (!shown) return URL.revokeObjectURL(render.url);
    const { url, ...info } = render;
    this.#keep({ layer: shown.layer, frame: shown.img, width: variant.width, url });
    this.real = info;
    this.offline = false;
    this.findings = realFindings(variant, dark);
    this.error = null;
    this.status = 'done';
    const found = await checks;
    if (!stale()) this.checks = found;
  }

  #keep(next: Shown | null) {
    if (this.#shown?.url) URL.revokeObjectURL(this.#shown.url);
    this.#shown = next;
    this.fit();
  }

  /** As wide as there is room for, never enlarged. */
  fit() {
    const shown = this.#shown;
    if (!shown?.frame || !this.#sheet || !this.#room) return;
    const scale = fitScale(shown.width, this.#room.clientWidth - 32);
    shown.layer.style.transform = scale === 1 ? '' : `scale(${scale})`;
    this.#sheet.style.width = `${Math.round(shown.width * scale)}px`;
    this.#sheet.style.height = `${Math.round(shown.frame.offsetHeight * scale)}px`;
  }

  destroy() {
    this.#gen++;
    this.#abort?.abort();
    this.#keep(null);
    this.#sheet = this.#room = null;
  }
}
