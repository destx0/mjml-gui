/** What is on Final Touch: one email, what the tools made of it, and how both are shown. Stays while the app is open, and over a reload of its tab. */
import { type ToolsRunner, createToolsRunner } from '../htmlTools/runner';
import { type PageSettings, loadSettings, saveSettings } from '../htmlTools/store';
import { editDelay } from '../htmlTools/studio/types';
import { type CharOptionId, TOOLS, type ToolId, type ToolRun, type ToolState } from '../htmlTools/toolsInfo';
import { type Places, placesOf, stepTexts } from './places';

/** Its own switches: what Studio's are doesn't change under it. */
export const SETTINGS_KEY = 'mahmail.finalTouch';
/** In the tab's own storage: an email is no setting. */
const EMAIL_KEY = 'mahmail.finalTouch.email';
const NAME = 'email.html';

export type Side = 'input' | 'output';
export type Look = 'code' | 'email';
export interface Email {
  name: string;
  text: string;
}

const stored = (): Email | null => {
  try {
    const e = JSON.parse(sessionStorage.getItem(EMAIL_KEY) || 'null');
    return e && typeof e.text === 'string' && typeof e.name === 'string' ? { name: e.name, text: e.text } : null;
  } catch {
    return null;
  }
};

export class Bench {
  /** Null: nothing opened yet. */
  email = $state.raw<Email | null>(stored());
  run = $state.raw<ToolRun | null>(null);
  steps = $state.raw<Partial<Record<ToolId, string>>>({});
  settings = $state<PageSettings>(loadSettings('', SETTINGS_KEY));
  views = $state<Record<Side, Look>>({ input: 'code', output: 'code' });
  chars = $state(false);
  failed = $state(false);
  places = $state.raw<Places | null>(null);
  /** The place of `places` gone to (-1: none yet). */
  at = $state(-1);

  #main: ToolsRunner = createToolsRunner();
  #alone: ToolsRunner = createToolsRunner({ background: true });
  #without: ToolsRunner = createToolsRunner({ background: true });
  #timer = 0;
  #pointTimer = 0;
  #pointed = 0;
  #tool: ToolId | null = null;
  /** Asked for before the places were known. */
  #wanted = false;
  /** What `run` was made from; what is being made now. */
  #made = '';
  #going: { key: string; done: Promise<void> } | null = null;

  #key = () => JSON.stringify([this.email?.text, this.settings.tools, this.settings.chars]);

  open = (email: Email) => {
    this.email = { name: email.name || NAME, text: email.text };
    this.#keep();
    void this.#process();
  };
  /** Typed in the code. */
  edit = (text: string) => {
    if (!this.email || text === this.email.text) return;
    this.email = { ...this.email, text };
    this.point(null);
    clearTimeout(this.#timer);
    this.#timer = window.setTimeout(() => {
      this.#keep();
      void this.#process();
    }, editDelay(text.length));
  };

  /** The output of what is there now, also right after a key was pressed. Null: the tools failed on it. */
  fresh = async (): Promise<string | null> => {
    while (this.email && this.#made !== this.#key() && !this.failed) await this.#process();
    return this.email && !this.failed ? this.run!.html : null;
  };

  tool = (id: ToolId) => {
    this.settings.tools[id] = !this.settings.tools[id];
    this.#changed();
  };
  char = (id: CharOptionId) => {
    this.settings.chars[id] = !this.settings.chars[id];
    this.#changed();
  };
  #changed() {
    this.point(null);
    saveSettings($state.snapshot(this.settings), SETTINGS_KEY);
    void this.#process();
  }

  /** The pointer rests on a tool: where it worked lights up in the code. */
  point = (id: ToolId | null) => {
    clearTimeout(this.#pointTimer);
    const my = ++this.#pointed;
    this.places = null;
    this.at = -1;
    this.#tool = id;
    this.#wanted = false;
    const { email, run } = this;
    if (!id || !email || !run || !this.steps[id]) return;
    this.#pointTimer = window.setTimeout(async () => {
      const on = (test: (t: ToolId) => boolean) => Object.fromEntries(TOOLS.map((t) => [t.id, test(t.id)])) as ToolState;
      const { tools, chars } = this.settings;
      const [alone, without] = await Promise.all([this.#alone.run(email.text, on((t) => t === id), chars), this.#without.run(email.text, on((t) => t !== id && tools[t]), chars)]);
      if (my !== this.#pointed || !alone || !without) return;
      this.places = placesOf({ input: email.text, alone: alone.html, without: without.html, output: run.html });
      if (this.#wanted) this.at = 0;
    }, 120);
  };
  /** To the next place where it worked, round and round. */
  next = (id: ToolId) => {
    // By the keyboard nothing was pointed at.
    if (this.#tool !== id) this.point(id);
    const { places } = this;
    if (!places) return void (this.#wanted = true);
    const n = Math.max(places.input.length, places.output.length);
    if (n) this.at = (this.at + 1) % n;
  };

  #process(): Promise<void> {
    clearTimeout(this.#timer);
    const { email } = this;
    const key = this.#key();
    if (!email || this.#made === key) return Promise.resolve();
    if (this.#going?.key === key) return this.#going.done;
    this.failed = false;
    const going = {
      key,
      done: this.#main.run(email.text, this.settings.tools, this.settings.chars).then((run) => {
        // A newer one took its place.
        if (this.#going !== going) return;
        this.#going = null;
        if (!run) return void (this.failed = true);
        this.#made = key;
        this.run = run;
        this.steps = stepTexts(email.text, run);
      }),
    };
    this.#going = going;
    return going.done;
  }

  #keep() {
    try {
      sessionStorage.setItem(EMAIL_KEY, JSON.stringify(this.email));
    } catch {
      // No room, or none at all: it is there until the tab is reloaded.
    }
  }

  /** The page opens, and closes: the tools' workers are only there in between. */
  start() {
    void this.#process();
  }
  stop() {
    this.point(null);
    clearTimeout(this.#timer);
    this.#keep();
    this.#going = null;
    [this.#main, this.#alone, this.#without].forEach((r) => r.dispose());
  }
}
