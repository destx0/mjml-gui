# Icon card: Wrong turn

Starts with two equal columns, as in other editors, and repairs it by properties.

**27 steps, effort 67.** ✓ Text beside the icon (true) · ✓ In a box (true) · ✓ Gap 12–20 (16) · ✓ Centred on the icon (-1) · ✓ Title and line close (11) · ✓ Title bold (true) · ✓ Same space above and below (4)

| # | Step | Why | Where it was | What changed | Took |
|---|---|---|---|---|---|
| 1 | Drag **2 cols** from Elements after “Write your message” | Icon left, text right: two columns | Layout, no. 6 |  | 1 drag, 1 click |
| 2 | Drag **Image** from Elements before “Left” | The icon | Content, no. 4 |  | 1 drag, 1 click, 2 corrections |
| 3 | Select “Left” | The example text isn’t needed |  | **“Do it to the other one” lay over it** | 1 click, 1 key |
| 4 | Press Delete |  |  |  | 1 key |
| 5 | Select “image” |  |  |  | 1 click |
| 6 | Set **Source** to cid:truck | My icon | Image, row 1 | image src: none → cid:truck | 3 clicks, 1 key |
| 7 | Set **Size** (Width) to 48 | Far too big for an icon | Image, row 4 (3px below the edge) | image width: none → 48 | 3 clicks, 1 key, 1 scroll |
| 8 | Write “Fast delivery” |  |  |  | 2 clicks, 2 keys |
| 9 | Drag **Text** from Elements after “Fast delivery” | The second line | Content, no. 2 |  | 1 drag, 1 click, 1 correction |
| 10 | Write “Order before 3 pm and it arrives tomorrow.” |  |  |  | 2 clicks, 2 keys |
| 11 | Right-click “image”: Select around it > Column | The icon’s column is much too wide |  |  | 3 clicks |
| 12 | Set **Width** to 48px | As wide as the icon | Layout, row 1 | column width: none → 48px | 3 clicks, 1 key |
| 13 | Right-click “image”: Select around it > Row |  |  |  | 3 clicks |
| 14 | Set **Columns** to Middle | Text centred on the icon | Layout, row 4 | columns valign: none → middle | 1 click |
| 15 | Set **Stack** to off | The icon should stay beside the text on phones | Layout, row 5 | columns no-stack: none → on | 1 click |
| 16 | Drag **Box** from Elements onto “Fast delivery” | It needs a card around it | Layout, no. 2 | offered: Into the box / Card | 1 drag, 1 click |
| 17 | Undo | It only went around the title |  |  | 1 key |
| 18 | Drag **Box** from Elements after “Write your message” | A box first, then move everything in | Layout, no. 2 |  | 1 drag, 1 click |
| 19 | Right-click “image”: Select around it > Row |  |  |  | 3 clicks |
| 20 | Drag the selected block by its handle after “Boxed content” | Into the box |  |  | 1 drag |
| 21 | Select “Boxed content” |  |  |  | 1 click |
| 22 | Press Delete |  |  |  | 1 key |
| 23 | Select “Fast delivery” | To style the title |  |  | 1 click |
| 24 | Set **Weight** to Bold | The title should stand out | Style, row 4 | text font-weight: none → bold | 2 clicks |
| 25 | Drag the bottom margin number on the canvas to 4 | Title and line are too far apart |  | text margin-bottom: none → 4px | 1 drag |
| 26 | Select “Order before 3 pm and it arrives tomorrow.” | More space below than above, and the text sits too high |  |  | 1 click |
| 27 | Drag the bottom margin number on the canvas to 0 | No space needed under the last text |  | text margin-bottom: none → 0 | 1 drag |

## The result

```
section
  heading “Hello ${firstName}”
  text “Write your message here. Select any text on the canvas to ed”
  box
    columns
      column
        image
      column
        text “Fast delivery”
        text “Order before 3 pm and it arrives tomorrow.”  ← selected
  button “Call to action”
section
  divider
  text “You are receiving this email because you signed up.”
```

```html
<head>
  <title>Welcome</title>
  <meta name="preheader" content="">
  <link rel="stylesheet" href="../styles/system.scss">
  <link rel="stylesheet" href="../styles/basic.scss">
</head>
<body class="email" width="600" stack-at="600px">
  <section>
    <h1>Hello ${firstName}</h1>
    <p>Write your message here. Select any text on the canvas to edit it.</p>
    <box class="box">
      <row gap="16px" valign="middle" no-stack>
        <col width="48px"><img src="cid:truck" alt="" width="48"></col>
        <col>
          <p style="font-weight:bold;margin-bottom:4px">Fast delivery</p>
          <p style="margin-bottom:0">Order before 3 pm and it arrives tomorrow.</p>
        </col>
      </row>
    </box>
    <btn class="btn" href="https://example.com" align="left">Call to action</btn>
  </section>
  <section class="fine-print">
    <hr class="divider">
    <p class="small">You are receiving this email because you signed up.</p>
  </section>
</body>
```
