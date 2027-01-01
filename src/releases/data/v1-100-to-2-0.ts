import type { Era } from '../types';

export const folders: Era = {
  id: 'in-your-folders',
  title: 'In your folders',
  summary: 'The app’s own server opens folders, follows what changes in them, and keeps versions, renders and settings on disk.',
  releases: [
    {
      version: '2.0.0',
      date: '2027-01-01',
      title: 'mahMail works in your folders',
      summary: 'On your own computer the app and its small server now share the work: the server has your folders, versions, Outlook renders and settings, the browser has everything you see. The public copy works as before.',
      features: [
        '**Your settings are kept on disk** and are the same in every browser and tab on this computer. Clearing a browser loses none of them.',
        '**`node update.js --shortcuts`** puts mahMail in the Start menu and on the desktop.',
      ],
      improvements: [
        'The Windows package has no `.cmd` or `.bat` to start it any more: the shortcuts run Node itself. Shortcuts you already have keep working.',
        'On Windows, PowerShell and Word start when you first pick Word or Outlook as an inbox, not with mahMail. **Start it with mahMail** in Settings → Emulators brings the old way back.',
        'Updates use the office network’s own certificates and proxy, and need PowerShell only when that isn’t enough.',
        'Folders, live changes, real Git and kept renders came step by step in versions 1.100 to 1.104, below.',
      ],
    },
    {
      version: '1.104.0',
      date: '2027-01-01',
      title: 'Real Outlook renders, kept and lighter',
      summary: 'On the app’s own server, pictures drawn by Word or Outlook go through that server and are kept on disk.',
      features: [
        '**An email drawn before shows at once**, also after a restart, in another tab, or while the Outlook worker is off. **Renders kept on disk** in Settings → Emulators says how much.',
        '**Only `localhost` is used**: the browser no longer talks to the worker’s own port, which some office security tools block.',
      ],
      improvements: [
        'Pictures in an opened folder are read from the disk by the server, not sent along by the browser.',
        'Renders asked for twice are drawn once, and one that a newer edit replaced is never begun.',
        'On a laptop one copy of Word draws, instead of up to three. **Word copies at once** changes it.',
      ],
    },
    {
      version: '1.103.0',
      date: '2027-01-01',
      title: 'Projects follow the folder live',
      summary: 'With a folder opened through the app’s own server, projects and the Send page show changes made elsewhere in a moment.',
      features: [
        '**Save in VS Code, see it on the canvas**: emails, components, stylesheets, fonts and pictures are read again as soon as they change. Two tabs on one project stay the same.',
        '**Autosave never replaces someone else’s work**: when the open email was changed on disk meanwhile, you choose which one stays.',
        '**New projects and .eml files appear by themselves** on Projects and in Send.',
      ],
      improvements: [
        'Projects open faster: a whole project is read in two requests.',
        'Pictures come straight from the folder when they are shown, and take no memory before that.',
        'A save that fails says so, and is tried again.',
        'In a folder with many .eml files, Send lists the newest 300.',
      ],
    },
    {
      version: '1.102.0',
      date: '2027-01-01',
      title: 'Versions use the Git on your computer',
      summary: 'With a folder opened through the app’s own server, versions, branches and merges are done by Git itself. Without Git installed, the app brings its own.',
      features: [
        '**A real `.git` everywhere**: histories that were kept in `.mahmail-history` get their real name, so VS Code and any Git app show the same versions.',
        '**Commits and branch switches made elsewhere show up by themselves** in Studio.',
      ],
      improvements: [
        'Line endings and Git LFS follow this computer’s own Git settings.',
        'Comparing two versions reads only what differs.',
        'Opening a folder never runs hooks or commands the folder brings along.',
      ],
    },
    {
      version: '1.101.0',
      date: '2027-01-01',
      title: 'Stylesheets are plain CSS',
      summary: 'Projects are styled with ordinary `.css` files. Nothing needs compiling first, so there is less to load and less to wait for.',
      features: [
        '**Design tokens are CSS variables**: write `--brand: #295a76;` in `:root` and use it as `var(--brand)`. Emails get the finished value, because inboxes don’t know variables.',
        '**`@import` puts another stylesheet of the project in place**, the shared library’s too.',
        '**Projects with Sass are turned into CSS for you**: opening one offers it, and “Turn Sass into CSS” is in the command palette. The colors, sizes and breakpoints stay the same, and the version before is kept under Versions.',
      ],
      improvements: [
        'The Inspector and the code view show and change the variable where it is written, in whichever file that is.',
        'An unknown variable, a missing `@import` and Sass left in a `.css` file are pointed out in the code.',
        'The app is about 5 MB smaller.',
      ],
    },
    {
      version: '1.100.0',
      date: '2027-01-01',
      title: 'Folders open through the app’s own server',
      summary: 'On this computer (`localhost`), the small server that starts mahMail now reads and writes your folders itself. The public copy works as before, through Chrome.',
      features: [
        '**No more permission questions**: a folder is opened once in the app’s own folder window. After a reload or a restart it is simply there, in any browser.',
        '**Changes made elsewhere appear by themselves**: save a file in VS Code, switch a branch or drop a picture in the folder, and every open tab shows it in a moment. Nothing is looked through again and again.',
        '**Nobody’s work is overwritten**: a save that would replace a newer file is stopped, and asks which one to keep.',
      ],
      improvements: [
        'Studio loads pictures from the folder when they are shown, and keeps none of them in memory.',
        'Versions are kept in a real `.git` folder, also where Chrome doesn’t allow it.',
        '“Open in VS Code” knows where the files are, without asking.',
      ],
      fixes: ['Text typed while a file was being read again is never lost.'],
    },
  ],
};
