<!--
  How to install the Windows copy: one line (Node), three other ways,
  then opening, first run, updating and the rest. The commands point at this
  mahMail server; inside the offline copy, at the hosted one.
-->
<script lang="ts">
  import AppHeader from '../src/ui/kit/AppHeader.svelte';
  import Kbd from '../src/ui/kit/Kbd.svelte';
  import Select from '../src/ui/kit/Select.svelte';
  import { applyTheme, currentThemeId, listThemes } from '../src/ui/theme';
  import CopyCommand from '../src/ui/kit/CopyCommand.svelte';

  const origin = /(^|\.)pugg\.in$/.test(location.hostname) ? location.origin : 'https://mahmail.pugg.in';
  /**
   * When Node can't connect (it doesn't know an office's proxy), Windows gets the same file through
   * PowerShell, as the installer does for the rest. No `"`, `$`, `%`, `!` or backtick in it: it has
   * to read the same in cmd, PowerShell and bash.
   */
  const nodeLine = (js: string) =>
    `node -e "fetch('${js}').then(r=>r.ok?r.text():Promise.reject(r.status)).catch(e=>process.platform=='win32'?''+child_process.execFileSync('powershell.exe',['-NoProfile','[Console]::Write((irm ${js}))']):Promise.reject(e)).then(eval)"`;
  const CMD = {
    ps: `irm ${origin}/install | iex`,
    cmd: `curl.exe -L ${origin}/get -o mahmail.zip && tar -xf mahmail.zip && cd mahmail && node serve.js --open`,
    node: nodeLine(`${origin}/install.js`),
    npx: `npx -y ${origin}/mahmail.tgz`,
  };
  const OTHER = [
    { title: 'PowerShell', when: 'If the Node line is blocked', cmd: CMD.ps, note: 'ps' },
    { title: 'Command Prompt', when: 'If PowerShell is blocked too', cmd: CMD.cmd, note: 'cmd' },
    { title: 'npx', when: 'When npm works on the PC', cmd: CMD.npx, note: 'npx' },
  ] as const;

  /** Where mahMail runs on the reader's PC (localhost, never 127.0.0.1: Zscaler and the like flag that one): agents connect to that one, never to the public address. */
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) ? `http://localhost:${location.port || 80}` : 'http://localhost:24817';
  /** The steps are at /skills/setup.md (tools/skills/mahmail-setup): the agent does them, tools and skills in one go. */
  const AGENT_PROMPT = `Set up mahMail for yourself, its MCP server and its skills: read ${local}/skills/setup.md and do every step. If you can't open that address, try curl, then ${origin}/skills/setup.md. Tell me when it is done, or what you need from me.`;
  const SKILLS = [
    { name: 'mahmail', does: 'Write and edit .mah emails, export .vm', say: 'make an email' },
    { name: 'email-xray', does: 'Measure it in every inbox', say: 'x-ray this email' },
    { name: 'email-compare', does: 'What differs, what an edit changed', say: 'what changed?' },
    { name: 'email-fix', does: 'Fix it so that it holds, and prove it', say: 'do the fixes' },
    { name: 'email-review', does: 'Decide together on the Review page', say: 'open a review' },
    { name: 'email-group', does: 'Many templates, alike problems together', say: 'check all my templates' },
    { name: 'email-data', does: 'Sample values and test cases', say: 'make test cases' },
    { name: 'email-minify', does: 'Ready to send, or readable', say: 'minify' },
    { name: 'mahmail-setup', does: 'All of this again, up to date', say: 'update the mahmail skills' },
  ];

  const themes = listThemes().map((t) => ({ value: t.id, label: t.name }));
  let theme = $state(currentThemeId());
  const setTheme = (id: string) => {
    theme = id;
    applyTheme(id, true);
  };
</script>

<div class="ui min-h-screen bg-ground">
  <div class="sticky top-0 z-10">
    <AppHeader title="Install" icon="desktop" homeHref="/" homeLabel="Open mahMail" onClose={() => (location.href = '/')} closeLabel="Back to mahMail">
      {#snippet actions()}
        <Select label="Theme" value={theme} options={themes} onchange={setTheme} class="w-44" />
      {/snippet}
    </AppHeader>
  </div>

  <main class="mx-auto max-w-[720px] px-6 pb-20 pt-12 text-base text-fg-2">
    <h1 class="text-2xl font-semibold tracking-tight text-fg">Install mahMail</h1>
    <p class="mt-1 text-sm text-fg-3">Windows · no administrator · no .exe</p>
    <p class="mt-4 max-w-[62ch]">
      One line puts mahMail on your PC. All it needs is Node.js 18 or newer (<a href="https://nodejs.org" rel="noopener">nodejs.org</a>). Run the same line
      again to update.
    </p>

    <section class="mt-8" aria-labelledby="node">
      <div class="mb-2 flex items-baseline gap-3">
        <h2 id="node" class="text-md font-semibold text-fg">Node.js</h2>
        <span class="text-xs font-medium text-primary">Recommended</span>
      </div>
      <CopyCommand command={CMD.node} large />
      <p class="mt-3 max-w-[66ch] text-sm">
        Open any terminal (Start → type <b class="font-medium text-fg">cmd</b> or <b class="font-medium text-fg">PowerShell</b>) → paste →
        <Kbd>Enter</Kbd>. Puts mahMail in <code>%LOCALAPPDATA%\mahMail</code>, adds it to the Start menu and the desktop, and opens it. Works on Mac and
        Linux too.
      </p>
    </section>

    <details class="mt-8">
      <summary class="cursor-pointer text-sm font-medium text-fg-2 hover:text-fg">Other ways</summary>
      <div class="mt-3 border-b border-border">
      {#each OTHER as way (way.title)}
        <section class="border-t border-border py-4">
          <div class="mb-2 flex items-baseline justify-between gap-4">
            <h3 class="font-medium text-fg">{way.title}</h3>
            <span class="text-xs text-fg-3">{way.when}</span>
          </div>
          <CopyCommand command={way.cmd} />
          <p class="mt-2 max-w-[66ch] text-sm">
            {#if way.note === 'ps'}
              Same install, over the PC’s own network settings. Paste it in a PowerShell window.
            {:else if way.note === 'cmd'}
              Uses the <code>curl</code> and <code>tar</code> built into Windows 10 and 11. Installs into a <code>mahmail</code> folder where you run it; start
              it there with <code>node serve.js --open</code>, or add the shortcuts once with <code>node update.js --shortcuts</code>.
            {:else}
              Same install, through npm.
            {/if}
          </p>
        </section>
      {/each}
      </div>
    </details>

    <h2 class="mb-3 mt-12 text-md font-semibold text-fg">Open it next time</h2>
    <ol class="steps grid list-none gap-3 pl-0">
      <li>
        <b class="font-medium text-fg">Start menu</b> (or the desktop) → <b class="font-medium text-fg">mahMail</b>. A small black window opens and the
        browser shows <code>http://localhost:24817/</code>.
      </li>
      <li>Keep that window open while you work: closing it stops mahMail. Already running? The shortcut just opens the browser again.</li>
      <li>Your emails and projects are kept in the browser for that address, so always open the same one (bookmark it).
        Before v1.89.1 it was <code>127.0.0.1</code> instead of <code>localhost</code>: work saved there still opens there.</li>
    </ol>

    <h2 class="mb-3 mt-12 text-md font-semibold text-fg">First run</h2>
    <p class="max-w-[66ch]">
      To send test emails, open <b class="font-medium text-fg">Settings</b> on the Projects screen and paste the Resend key, the sender and who may receive
      tests. They’re saved in <code>.env</code> in the mahMail folder and kept through updates.
    </p>

    <h2 class="mb-3 mt-12 text-md font-semibold text-fg">Update</h2>
    <ul class="grid gap-2 pl-5 [list-style:disc] marker:text-fg-3">
      <li>
        In the app: the menu next to the mahMail name → <b class="font-medium text-fg">Check for updates</b> → <b class="font-medium text-fg">Update now</b>.
        It restarts by itself.
      </li>
      <li>Or run the install line again, or <code>node update.js</code> in the mahMail folder.</li>
    </ul>

    <section aria-labelledby="agents">
      <h2 id="agents" class="mb-3 mt-12 text-md font-semibold text-fg">Connect an AI agent</h2>
      <p class="mb-3 max-w-[66ch]">
        Antigravity, Claude Code, Codex, Cursor and others. Paste this to your agent: it adds the tools (MCP) and the skills by itself. The same again
        updates them.
      </p>
      <CopyCommand command={AGENT_PROMPT} large prose />
      <p class="mt-3 max-w-[66ch] text-sm">
        mahMail has to be running, with Chrome, Edge or Chromium on the PC. Only this PC can use the tools, and they write a file only when your agent asks
        for it.
      </p>
      <dl id="skills" class="mt-5 border-b border-border text-sm">
        {#each SKILLS as skill (skill.name)}
          <div class="grid grid-cols-[120px_1fr_auto] items-baseline gap-4 border-t border-border py-2 max-sm:grid-cols-[120px_1fr]">
            <dt><a href="/skills/{skill.name}/SKILL.md" title="Read this skill">{skill.name}</a></dt>
            <dd>{skill.does}</dd>
            <dd class="text-fg-3 max-sm:hidden">“{skill.say}”</dd>
          </div>
        {/each}
      </dl>
    </section>

    <h2 class="mb-1 mt-12 text-md font-semibold text-fg">More</h2>
    <div class="border-b border-border">
      <details class="more">
        <summary>Install somewhere else, or don’t start it yet</summary>
        <p class="mb-2">Set these in PowerShell before the line (every line but the Command Prompt one reads them):</p>
        <CopyCommand command={"$env:MAHMAIL_DIR = 'D:\\mahMail'\n$env:MAHMAIL_NO_START = '1'"} />
      </details>
      <details class="more">
        <summary>Another port</summary>
        <p><code>node serve.js --open --port 8080</code>, in the mahMail folder. Emails saved on one port don’t show on another.</p>
      </details>
      <details class="more">
        <summary>Uninstall</summary>
        <p>
          Close the mahMail window, delete <code>%LOCALAPPDATA%\mahMail</code> and the two <b class="font-medium text-fg">mahMail</b> shortcuts. Nothing else
          was changed: no registry, no system folders.
        </p>
      </details>
      <details class="more">
        <summary>Troubleshooting</summary>
        <ul class="grid gap-2 pl-5 [list-style:disc] marker:text-fg-3">
          <li><b class="font-medium text-fg">“node is not recognized”</b>: install Node.js 18+ from nodejs.org, then open a new window.</li>
          <li>
            <b class="font-medium text-fg">Antivirus or a security policy</b> may block or warn about a line that downloads and runs a script (PowerShell’s
            <code>iex</code> most often). Try another line, or allow it if your policy permits.
          </li>
          <li><b class="font-medium text-fg">The Node line can’t connect</b>: it already tries PowerShell’s connection on Windows. Still nothing? Use the PowerShell or the Command Prompt line.</li>
          <li><b class="font-medium text-fg">fetch failed / ECONNREFUSED</b> with npx: the network needs its proxy; use the Node.js or PowerShell line.</li>
          <li><b class="font-medium text-fg">Word and Outlook previews</b> need Microsoft Office on the PC. What draws them starts when you first pick one; nothing else to run.</li>
        </ul>
      </details>
    </div>

    <p class="mt-12 text-sm text-fg-3">
      Every download is checked against its checksum before anything is replaced. mahMail never asks for administrator rights.
    </p>
  </main>
</div>

<style>
  main :global(code) {
    padding: 1px 5px;
    border-radius: 4px;
    background: var(--mj-code-bg);
    color: var(--mj-fg);
    font-size: 0.9em;
  }
  /* Numbered steps: the number in the accent, hanging. */
  .steps {
    counter-reset: step;
  }
  .steps li {
    position: relative;
    padding-left: 32px;
    counter-increment: step;
  }
  .steps li::before {
    content: counter(step);
    position: absolute;
    left: 0;
    top: 1px;
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--mj-accent-soft);
    color: var(--mj-accent);
    font-size: 11px;
    font-weight: 600;
  }
  .more {
    border-top: 1px solid var(--mj-line-2);
  }
  .more summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 44px;
    color: var(--mj-fg);
    font-weight: 500;
    cursor: pointer;
    list-style: none;
  }
  .more summary::-webkit-details-marker {
    display: none;
  }
  .more summary::after {
    content: '';
    width: 7px;
    height: 7px;
    margin-right: 4px;
    border-right: 1.5px solid var(--mj-fg-3);
    border-bottom: 1.5px solid var(--mj-fg-3);
    transform: rotate(45deg);
    transition: transform 0.15s;
  }
  .more[open] summary::after {
    transform: rotate(225deg);
  }
  .more > :not(summary) {
    margin-bottom: 16px;
  }
</style>
