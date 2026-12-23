# Icon card: Knows some

Knows Box and Icon row, builds from the outside in.

**14 steps, effort 33.** ✓ Text beside the icon (true) · ✓ In a box (true) · ✓ Gap 12–20 (16) · ✓ Centred on the icon (-1) · ✓ Title and line close (11) · ✓ Title bold (true) · ✓ Same space above and below (4)

| # | Step | Why | Where it was | What changed | Took |
|---|---|---|---|---|---|
| 1 | Drag **Box** from Elements after “Write your message” | The card first | Layout, no. 2 |  | 1 drag, 1 click |
| 2 | Drag **Icon row** from Elements after “Boxed content” | An icon with text, inside the box | Layout, no. 4 |  | 1 drag, 1 click |
| 3 | Select “Boxed content” | The example text isn’t needed |  |  | 1 click |
| 4 | Press Delete |  |  |  | 1 key |
| 5 | Select “image” |  |  |  | 1 click |
| 6 | Set **Source** to cid:truck | My icon | Image, row 1 | image src: none → cid:truck | 3 clicks, 1 key |
| 7 | Write “Fast delivery” |  |  |  | 2 clicks, 2 keys |
| 8 | Drag **Text** from Elements after “Fast delivery” | The second line | Content, no. 2 |  | 1 drag, 1 click, 1 correction |
| 9 | Write “Order before 3 pm and it arrives tomorrow.” |  |  |  | 2 clicks, 2 keys |
| 10 | Select “Fast delivery” | To style the title |  |  | 1 click |
| 11 | Set **Weight** to Bold | The title should stand out | Style, row 4 | text font-weight: none → bold | 2 clicks |
| 12 | Drag the bottom margin number on the canvas to 4 | Title and line are too far apart |  | text margin-bottom: none → 4px | 1 drag |
| 13 | Select “Order before 3 pm and it arrives tomorrow.” | More space below than above, and the text sits too high |  |  | 1 click |
| 14 | Drag the bottom margin number on the canvas to 0 | No space needed under the last text |  | text margin-bottom: none → 0 | 1 drag |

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
        <col width="60px"><img src="cid:truck" width="60" height="60" alt=""></col>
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
