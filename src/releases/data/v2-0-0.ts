import { majorRelease } from '../search';
import type { Release } from '../types';

/** The whole way from 1.99 to 2.0, which went out in steps (1.100 to 1.104). */
export const twoPointZero: Release = majorRelease(
  {
    version: '2.0.0',
    date: '2027-01-01',
    title: 'A new architecture, built around your folders',
    summary:
      'In 1.x the browser did everything, and had to ask Chrome for every folder. In 2.0 a small server on your own computer does the work with files, and the browser only shows it. Everything from 1.100 to here led to this.',
  },
  {
    scene: 'folder',
    diagrams: [
      {
        id: 'parts',
        title: 'Who does what',
        text: 'Five jobs moved from the browser tab to the server that already ran on your computer. It sits next to your files, so it needs no permission from Chrome, and every tab and browser shares what it knows.',
      },
      {
        id: 'saves',
        title: 'How a save travels',
        text: 'The folder is the one truth. The server hears of every change and passes it on, usually in under a second, and it checks each save before it writes.',
      },
      {
        id: 'ways',
        title: 'Two ways in, one app',
        text: 'The same screens work with either. The public copy can’t reach your server, so there Chrome opens the folder, as in 1.x.',
      },
    ],
    changes: [
      { what: 'Opening a folder', before: 'Chrome could ask for permission again after a reload.', now: 'Open it once. It is there after a restart, in any browser.' },
      { what: 'Saving in VS Code', before: 'mahMail had to look through the folder to notice.', now: 'Every open tab shows it, usually in under a second.' },
      { what: 'Two people, one file', before: 'The last save could win.', now: 'A save never replaces newer work. You choose which one stays.' },
      { what: 'Versions', before: 'Sometimes in `.mahmail-history`, which no other app knows.', now: 'In a real `.git`, shared with VS Code and every Git app.' },
      { what: 'Styles', before: 'Sass, compiled in the browser.', now: 'Plain CSS with variables. Nothing to compile.' },
      { what: 'Outlook renders', before: 'Gone after a restart.', now: 'Kept on disk and shown at once.' },
      { what: 'Blocked office PCs', before: 'Renders needed a second port, which some security tools block.', now: 'The browser talks to `localhost` only.' },
      { what: 'Laptops', before: 'Word and PowerShell started with mahMail.', now: 'They start when you first need them.' },
      { what: 'Settings', before: 'Each browser had its own.', now: 'One set for this computer, safe when a browser is cleared.' },
    ],
    chapters: [
      {
        title: 'Folders',
        icon: 'folder',
        text: 'On `localhost`, the app’s own server reads and writes your folders itself, so Chrome has nothing left to ask.',
        features: [
          'A folder is opened once, in the app’s own folder window. After a reload or a restart it is simply there.',
          'Save a file in VS Code, switch a branch or drop a picture in the folder: every open tab shows it by itself.',
          'A save that would replace a newer file is stopped, and asks which one to keep.',
        ],
        improvements: [
          'Studio loads pictures from the folder when they are shown, and keeps none of them in memory.',
          '“Open in VS Code” knows where the files are, without asking.',
        ],
        fixes: ['Text typed while a file was being read again is never lost.'],
      },
      {
        title: 'Projects and Send',
        icon: 'refresh',
        text: 'The editor and the Send page follow their folder live, just as Studio does.',
        features: [
          'Change an email, component, stylesheet, font or picture anywhere, and the canvas shows it. Two tabs on one project stay the same.',
          'Autosave asks first when the open email was changed on disk meanwhile.',
          'New projects appear on Projects, and new `.eml` files in Send, without a refresh.',
        ],
        improvements: [
          'Projects open faster: a whole project is read in two requests.',
          'Pictures come straight from the folder when they are shown, and take no memory before that.',
          'A save that fails says so, and is tried again.',
          'In a folder with many `.eml` files, Send lists the newest 300.',
        ],
      },
      {
        title: 'Versions',
        icon: 'branch',
        text: 'Versions, branches and merges are done by the Git on your computer. Without one, mahMail brings its own.',
        features: [
          'Every history is in a real `.git` folder, so VS Code and any Git app show the same versions.',
          'Commits and branch switches made elsewhere show up in Studio by themselves.',
        ],
        improvements: [
          'Line endings and Git LFS follow this computer’s own Git settings.',
          'Comparing two versions reads only what differs.',
        ],
      },
      {
        title: 'Plain CSS',
        icon: 'palette',
        text: 'Projects are styled with ordinary `.css` files. Sass is gone, and with it the wait for it.',
        features: [
          'Design tokens are CSS variables: write `--brand: #295a76;` in `:root` and use `var(--brand)`. Emails get the finished value, because inboxes don’t know variables.',
          '`@import` puts another stylesheet of the project in place, the shared library’s too.',
          'A project with Sass offers to become CSS when you open it. Its colors, sizes and breakpoints stay the same.',
        ],
        improvements: [
          'The Inspector and the code view change a variable where it is written, in whichever file that is.',
          'An unknown variable, a missing `@import` and Sass left in a `.css` file are pointed out in the code.',
        ],
      },
      {
        title: 'Outlook renders',
        icon: 'history',
        text: 'Pictures drawn by Word or Outlook go through the app’s own server and stay on disk.',
        features: [
          'An email drawn before shows at once: after a restart, in another tab, or while the Outlook worker is off.',
          '“Renders kept on disk” in Settings → Emulators sets how much is kept.',
        ],
        improvements: [
          'The server reads pictures in an opened folder from the disk; the browser no longer sends them along.',
          'A render asked for twice is drawn once, and one that a newer edit replaced is never begun.',
        ],
      },
      {
        title: 'Settings',
        icon: 'settings',
        text: 'They are in a file on this computer, no longer in one browser.',
        features: ['Every browser and tab on this computer has the same settings. Change one, and the others follow.'],
        improvements: ['Clearing a browser’s data loses none of them.'],
      },
      {
        title: 'Lighter on a laptop',
        icon: 'shrink',
        text: 'Heavy work waits its turn, happens once, and stops when nobody needs it.',
        improvements: [
          'The app is about 5 MB smaller.',
          'On a laptop one copy of Word draws instead of up to three. “Word copies at once” in Settings → Emulators changes it.',
          'PowerShell and Word start when you first pick Word or Outlook as an inbox, not with mahMail. “Start it with mahMail” brings the old way back.',
          'Git and other background work run beside the server, and rest when there is nothing to do.',
        ],
      },
      {
        title: 'The office PC',
        icon: 'desktop',
        text: 'Made for computers where a lot is blocked: Node is still all it needs.',
        features: ['`node update.js --shortcuts` puts mahMail in the Start menu and on the desktop.'],
        improvements: [
          'The package has no `.cmd` or `.bat` any more: the shortcuts run Node itself.',
          'Updates use the office network’s own certificates and proxy, and need PowerShell only when that isn’t enough.',
          'The browser talks to `localhost` only, never to the Outlook worker’s own port, which some security tools block.',
        ],
      },
      {
        title: 'Kept to this computer',
        icon: 'lock',
        text: 'A server that can open folders has to be strict about who asks.',
        improvements: [
          'It answers only mahMail’s own pages on this computer. Other websites, and the public copy, get nothing.',
          'It reads and changes files only inside folders you opened. The folder window shows names, never what is in a file.',
          'Opening a folder never runs hooks or commands the folder brings along.',
        ],
      },
    ],
    moving: [
      'On `localhost`, open your folders once more. After that they stay.',
      'Projects with Sass offer “Turn Sass into CSS” when you open them. The version before is kept under Versions.',
      'A `.mahmail-history` folder becomes `.git` when the app’s own server opens it. The public copy may not show that history afterwards.',
      'The public copy works as before, through Chrome.',
      'Shortcuts you already have keep working.',
    ],
  },
);
