---
name: mahmail
description: Writes and edits emails in mahMail's own format (.mah files with components, CSS and Velocity) and exports them as .vm. Use for "mahmail", "make an email", "new email", "add a section", "add a button", "make a component", "add a condition", "export as vm", and before editing any .mah file.
---
# Emails in .mah

Plain HTML, CSS and Velocity plus a few layout tags. mahMail compiles it to tables and inline styles: never write those, `<!--[if mso]>` or VML yourself.

A project: `emails/*.mah`, `components/Name.mah`, `styles/*.css`, `assets/` (pictures), `data.json` (sample values). Look at its components and classes first and use those.

```html
<head>
  <title>Your order</title>
  <meta name="preheader" content="It is on its way">
  <link rel="stylesheet" href="../styles/main.css">
</head>
<body class="email" width="600" stack-at="480px" lang="en">
  <box class="card">
    <h1>Hello ${firstName}</h1>
    #if($isMember)
      <Notice title="Your points"><p>You have ${points}.</p></Notice>
    #end
    <row gap="16px" valign="middle">
      <col width="60px"><img src="cid:van" width="60" height="60" alt=""></col>
      <col><p>Arrives ${day}</p></col>
    </row>
    <btn class="button" href="https://example.com" align="center">Track it</btn>
  </box>
</body>
```

`components/Notice.mah`, used as `<Notice>`:

```html
<box class="notice">
  <h2>{{title | Heading}}</h2>
  <content><p>Shown when the use has nothing inside.</p></content>
</box>
```

- `<box>` is the only container. Right in the body it can be `full-bleed`; padding, colour and border come from its class.
- `<row>` holds only `<col>`, and stacks on phones unless `no-stack`. Also: `<grid>`, `<menu>`, `<social>`, `<video>`, `<table>`.
- `<row fluid>` stacks without media queries too (some Gmail apps). A rounded `<btn>` with a variable in its label needs `width` or `outlook-width` for classic Outlook.
- `<box gap="16px">` spaces what is in it. On phones: `<img full-at>` is full width when stacked, `<row stack-reverse>` puts the last column on top, `<grid cols="4" mobile-cols="2">`. `<img dark-src="cid:logo-white">`: in dark mode (not Gmail).
- `#if`, `#else`, `#end`, `#foreach`: each at the start of its own line.
- `{{prop | default}}` is a component's setting, `${name}` is data. Lists: `<each>…</each>` in the component, `<item label="…">` in its use.
- CSS in the stylesheet, not `style=""`. `var(--x)` from `:root` works. Desktop first, phones in `@media (max-width: 480px)`. No flex, grid or position.
- Pictures: PNG or JPG with `width`, `height` and `alt`. `cid:van` is `assets/van.png`.

## Check
`email_map` on the file, with `data`: lines with `!` name the .mah file and line of a mistake. Fix them all. Other line numbers are of the compiled HTML: go by the words.

## Export
`email_minify` with `path` the .mah and `save_to` a `.vm`: Velocity stays in it, for Java. Never edit that file, edit the .mah.

Measuring: skill email-xray. Showing it: email-review.
