/**
 * The built-in elements for someone who doesn't know them yet: what each is
 * for in one line, and a small piece of email that shows it in use.
 */
const picture = (name: string, width: number, height: number) => `<img src="cid:${name}" width="${width}" height="${height}" alt="">`;
const cell = (title: string, text: string) => `<col><p><strong>${title}</strong><br>${text}</p></col>`;

interface Example {
  about: string;
  /** Drawn like any email, with the project's styles. */
  mah?: string;
  /** Has no look of its own: how it's written. */
  code?: string;
}

export const EXAMPLES: Record<string, Example> = {
  p: { about: 'A paragraph. Double-click it to write.', mah: '<p>Good morning! Your order is on its way and should be with you on Friday.</p>' },
  h2: { about: 'A title above what comes next.', mah: '<h2>Your order is on its way</h2>' },
  img: { about: 'A picture from your project, or a web address.', mah: picture('picture', 312, 150) },
  btn: { about: 'A link people can’t miss. It is drawn as a button in Outlook too.', mah: '<btn href="#">View your order</btn>' },
  list: { about: 'Points under each other, with dots or numbers.', mah: '<ul><li>Free returns for 30 days</li><li>Delivery on Saturdays</li><li>Pay later</li></ul>' },
  quote: { about: 'Someone’s words, set apart from the text.', mah: '<blockquote style="margin:0;padding:16px 20px;background-color:#f4f4f4;font-style:italic"><p>The best order I made this year.</p></blockquote>' },
  table: {
    about: 'Rows and columns of facts: an order, prices, dates.',
    mah: '<table stripe="#f6f6f6" lines="1px solid #e2e2e2" cell-padding="8px 12px"><tr><th>Item</th><th>Qty</th><th>Price</th></tr><tr><td>Coffee</td><td>2</td><td>€18</td></tr><tr><td>Filters</td><td>1</td><td>€4</td></tr></table>',
  },
  hr: { about: 'A thin line between two parts.', mah: '<p>One part of the email.</p><hr><p>And the next one.</p>' },
  menu: { about: 'Links side by side, usually at the top.', mah: '<menu separator="|"><a href="#">Home</a><a href="#">Offers</a><a href="#">Contact</a></menu>' },
  social: { about: 'Icons that lead to your pages elsewhere.', mah: '<social size="32" gap="12px"><a href="#" icon="cid:facebook" title="Facebook"></a><a href="#" icon="cid:instagram" title="Instagram"></a><a href="#" icon="cid:linkedin" title="LinkedIn"></a></social>' },
  video: { about: 'A picture with a play button that opens the video.', mah: picture('video', 312, 170) },
  spacer: { about: 'Empty room between two blocks.', mah: '<p>Above</p><div style="height:24px;line-height:24px;font-size:1px;background-color:#dcebe6">&nbsp;</div><p>Below</p>' },
  section: { about: 'A band of the email, from side to side. Give it a colour and put blocks in it.', mah: '<section style="background-color:#eef3f1;padding:20px"><h3>A section</h3><p>Everything in here belongs together.</p></section>' },
  box: { about: 'Keeps blocks together, with a background, border or space of their own.', mah: '<box style="padding:16px;background-color:#f6f6f6;border-radius:8px"><h3>A box</h3><p>With whatever you put in it.</p></box>' },
  grid: { about: 'Cells of one size that go on in the next row.', mah: `<grid cols="3" gap="10px">${['a', 'b', 'c', 'd', 'e', 'f'].map((n) => picture(n, 90, 60)).join('')}</grid>` },
  'row-icon': { about: 'A small picture with its text beside it.', mah: `<row gap="16px" valign="middle"><col width="60px">${picture('icon', 60, 60)}</col><col><p>Fast delivery, every day of the week</p></col></row>` },
  'bg-box': { about: 'Words over a picture, in Outlook too.', mah: '<section height="170" valign="middle" style="background-color:#3d5a6c;background-image:url(cid:background);background-size:cover;padding:24px;color:#ffffff;text-align:center"><h2>A headline over a picture</h2></section>' },
  'row-2': { about: 'Two columns side by side. On a phone they go under each other.', mah: `<row gap="16px">${cell('First', 'One column.')}${cell('Second', 'The other one.')}</row>` },
  'row-3': { about: 'Three columns side by side. On a phone they go under each other.', mah: `<row gap="12px">${cell('One', 'First.')}${cell('Two', 'Second.')}${cell('Three', 'Third.')}</row>` },
  'row-4': { about: 'Four columns side by side. On a phone they go under each other.', mah: `<row gap="10px">${['1', '2', '3', '4'].map((n) => `<col>${picture(`col${n}`, 70, 70)}</col>`).join('')}</row>` },
  'row-1-2': { about: 'A narrow column and a wide one.', mah: `<row gap="16px"><col width="33%">${picture('left', 98, 98)}</col><col width="67%"><p><strong>Wide</strong><br>Room for the text that goes with it.</p></col></row>` },
  'row-2-1': { about: 'A wide column and a narrow one.', mah: `<row gap="16px"><col width="67%"><p><strong>Wide</strong><br>Room for the text that goes with it.</p></col><col width="33%">${picture('right', 98, 98)}</col></row>` },
  if: { about: 'Shows what is in it only when the condition holds.', code: '#if($gold)\n  Your gold gift is waiting.\n#end' },
  'if-else': { about: 'Shows one thing or the other.', code: '#if($gold)\n  Your gold gift is waiting.\n#else\n  Become a gold member.\n#end' },
  foreach: { about: 'Repeats what is in it for every item of a list.', code: '#foreach($item in $items)\n  $item.name: $item.price\n#end' },
  set: { about: 'Gives a value a name, to use further down.', code: '#set($total = $price * $count)' },
  raw: { about: 'Your own HTML, sent exactly as you write it.', code: '<table>\n  <tr><td>Your HTML</td></tr>\n</table>' },
};
