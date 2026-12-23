# Icon card: Expert

Knows the ready-made cards and the right-click menu.

**11 steps, effort 30.** ✓ Text beside the icon (true) · ✓ In a box (true) · ✓ Gap 12–20 (16) · ✓ Centred on the icon (-2) · ✓ Title and line close (7) · ✓ Title bold (true) · ✓ Same space above and below (4)

| # | Step | Why | Where it was | What changed | Took |
|---|---|---|---|---|---|
| 1 | Drag **Icon card** from Elements after “Write your message” | There is a ready-made one | Cards, no. 5 (225px below the edge) |  | 1 drag, 1 click, 1 scroll |
| 2 | Set **icon *** to cid:truck | My icon | Component, row 2 | IconCard icon: icon → cid:truck | 3 clicks, 1 key |
| 3 | Set **text *** to Fast delivery | My title | Component, row 3 | IconCard text: text → Fast delivery | 3 clicks, 1 key |
| 4 | **Not possible:** A second line in the ready-made Icon card | It takes one text only |  |  |  |
| 5 | Right-click “IconCard”: Detach | As plain blocks it can take one |  |  | 2 clicks |
| 6 | Drag **Text** from Elements after “Fast delivery” | The second line | Content, no. 2 |  | 1 drag, 1 click, 1 scroll, 1 correction |
| 7 | Write “Order before 3 pm and it arrives tomorrow.” |  |  |  | 2 clicks, 2 keys |
| 8 | Select “Fast delivery” | To style the title |  |  | 1 click |
| 9 | Set **Weight** to Bold | The title should stand out | Style, row 4 (9px below the edge) | text font-weight: none → bold | 2 clicks, 1 scroll |
| 10 | Select “Order before 3 pm and it arrives tomorrow.” | More space below than above, and the text sits too high |  |  | 1 click |
| 11 | Drag the bottom margin number on the canvas to 0 | No space needed under the last text |  | text margin-bottom: none → 0 | 1 drag |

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
    <!-- A card with an icon and one line of text. -->
    <box class="icon-card">
      <row gap="16px" valign="middle" no-stack>
        <col width="60px"><img src="cid:truck" width="60" height="60" alt=""></col>
        <col>
          <p class="fs-18 m-0" style="font-weight:bold">Fast delivery</p>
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
