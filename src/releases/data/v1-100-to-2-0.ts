import type { Era } from '../types';
import { twoPointZero } from './v2-0-0';

export const folders: Era = {
  id: 'in-your-folders',
  title: 'In your folders',
  summary: 'The app’s own server opens folders, follows what changes in them, and keeps versions, renders and settings on disk.',
  releases: [
    {
      version: '2.3.0',
      date: '2027-01-01',
      title: 'Review: you and your agent go through emails together',
      summary: 'Your agent opens a page with every template, test case and inbox. You say what to fix and what is fine, it edits the files, and you see before and after on every screen.',
      features: [
        'A problem is listed once, however many screens have it. The list works like a mailbox: Pending, To send, Working and Settled. Settle a problem with one click, and take that back just as easily.',
        'Choose Fix, with a note if you like, or Fine. Fine is remembered: the same thing isn’t brought up again. Click anywhere in an email to comment on that spot.',
        'When your agent answers, every screen is drawn and measured again. You see which fixes work everywhere, where a problem is still there, and what changed that nobody asked for.',
        'Before and after stand side by side, under a slider, or take turns (B). Badges such as 56 → 24 px show what moved.',
        'The overview has a square for every template and test case, so up to 20 templates with 60 cases each stay easy to follow.',
        'The sidebar holds the decision, the conversation, and how the email is shown: inbox, size, X-ray and dark mode. S hides it.',
        'Six layouts and over thirty settings: where the list is, how full its rows are, what the page opens with, how a problem is marked, and more.',
        'Gmail’s limit of 102 KB is drawn as a line in the email, with what it cuts off greyed below.',
      ],
      improvements: ['Find it in the app menu as Review with an agent, and press Try an example to see the whole round without an agent.'],
    },
    {
      version: '2.2.0',
      date: '2027-01-01',
      title: 'AI agents work on many emails at once',
      summary: 'An agent connected to mahMail can measure several sections or emails side by side, and can minify and format them too.',
      features: [
        'X-rays asked for together are drawn together, up to four at a time: twelve long emails take about a second instead of three.',
        '`email_batch` holds up to 16 questions in one request: several sections, several emails, or one email with several test cases.',
        '`email_minify` makes one email or up to 60 ready to send: Outlook tags, extra >, Velocity and characters repaired, unused CSS and section markers out, then minified. It says what each step saved.',
        '`email_format` lays the code of `.html`, `.vm` and `.mah` emails out to read.',
      ],
      improvements: ['Minify and format write a file only where the agent is told to save it, and replace one only when it says so.'],
    },
    {
      version: '2.1.0',
      date: '2027-01-01',
      title: 'Smoother, and at home in any window',
      summary: 'Pages change without blank moments, small things move when you touch them, and every page works from a phone to a wide screen.',
      features: [
        'Pages open without a flash: the header stays, and what was on screen waits for what comes next. A page that takes longer shows its outline.',
        'Every page fits a narrow window or a phone. The header keeps the open tab and puts the others behind a button, the editor’s bar becomes two rows, and side panels lie over the work.',
        'In a narrow window Studio shows the code or the preview on the whole page. Made wider, it is as you left it.',
      ],
      improvements: [
        'Opening a project shows it on the project’s own card, then moves over to the email.',
        'Pages are fetched when you open the menu or point at a tab or a card, so they are often there by the click.',
        'Buttons go down a little when pressed, new tabs grow in, sections unfold, and project cards glide to their new places. With reduced motion set on your computer, they don’t.',
        'Preview, Code and Canvas follow each other without a white page between them.',
        'The header is there from the first moment of a reload, in your theme’s colors.',
      ],
      fixes: [
        'Studio opened by its address no longer starts a second time when you come back to its tab.',
        'Studio no longer says “Open some email HTML” for a moment while it opens your last file.',
        'In Settings the choices no longer lie over their own text in a narrow window.',
      ],
    },
    twoPointZero,
    {
      version: '1.104.0',
      date: '2027-01-01',
      title: 'Real Outlook renders, kept and lighter',
      summary: 'On the app’s own server, pictures drawn by Word or Outlook go through that server and are kept on disk.',
      features: [
        'An email drawn before shows at once, also after a restart, in another tab, or while the Outlook worker is off. Renders kept on disk in Settings → Emulators says how much.',
        'Only `localhost` is used: the browser no longer talks to the worker’s own port, which some office security tools block.',
      ],
      improvements: [
        'Pictures in an opened folder are read from the disk by the server, not sent along by the browser.',
        'Renders asked for twice are drawn once, and one that a newer edit replaced is never begun.',
        'On a laptop one copy of Word draws, instead of up to three. Word copies at once changes it.',
      ],
    },
    {
      version: '1.103.0',
      date: '2027-01-01',
      title: 'Projects follow the folder live',
      summary: 'With a folder opened through the app’s own server, projects and the Send page show changes made elsewhere in a moment.',
      features: [
        'Save in VS Code, see it on the canvas: emails, components, stylesheets, fonts and pictures are read again as soon as they change. Two tabs on one project stay the same.',
        'Autosave never replaces someone else’s work: when the open email was changed on disk meanwhile, you choose which one stays.',
        'New projects and .eml files appear by themselves on Projects and in Send.',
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
        'A real `.git` everywhere: histories that were kept in `.mahmail-history` get their real name, so VS Code and any Git app show the same versions.',
        'Commits and branch switches made elsewhere show up by themselves in Studio.',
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
        'Design tokens are CSS variables: write `--brand: #295a76;` in `:root` and use it as `var(--brand)`. Emails get the finished value, because inboxes don’t know variables.',
        '`@import` puts another stylesheet of the project in place, the shared library’s too.',
        'Projects with Sass are turned into CSS for you: opening one offers it, and “Turn Sass into CSS” is in the command palette. The colors, sizes and breakpoints stay the same, and the version before is kept under Versions.',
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
        'No more permission questions: a folder is opened once in the app’s own folder window. After a reload or a restart it is simply there, in any browser.',
        'Changes made elsewhere appear by themselves: save a file in VS Code, switch a branch or drop a picture in the folder, and every open tab shows it in a moment. Nothing is looked through again and again.',
        'Nobody’s work is overwritten: a save that would replace a newer file is stopped, and asks which one to keep.',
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
