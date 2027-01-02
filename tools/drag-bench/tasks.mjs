/** The drags: what is dragged, where one lets go, and what the email should be then (`+` is what was added). */
const email = (body) => `<body width="600">\n${body}\n</body>\n`;
const pic = '<img src="" width="64" height="64" alt="Pic">';

export const EMAILS = {
  list: email('<box>\n<h1>Title</h1>\n<p>Alpha</p>\n<p>Beta</p>\n<p>Gamma</p>\n</box>\n<box>\n<p>Delta</p>\n</box>'),
  pics: email(`<box>\n<h1>Title</h1>\n${pic}\n<p>Alpha</p>\n<p>Beta</p>\n</box>`),
  card: email(`<box>\n<p>Top</p>\n<box style="padding: 16px; background-color: #eeeeee">\n<p>One</p>\n<p>Two</p>\n</box>\n<p>Low</p>\n${pic}\n</box>`),
  cols: email('<box>\n<p>Top</p>\n<row gap="16px">\n<col>\n<p>Left</p>\n</col>\n<col>\n<p>Right</p>\n</col>\n</row>\n<p>Low</p>\n</box>'),
  cond: email('<box>\n<h2>Top</h2>\n#if($vip)\n<p>Yes</p>\n#else\n<p>No</p>\n#end\n<p>Mid</p>\n<p>Low</p>\n</box>'),
  buttons: email('<box>\n<h2>Title</h2>\n<btn href="https://example.com">Alpha</btn>\n<hr>\n<p>Beta</p>\n</box>'),
  icons: email(`<box>\n<p>Top</p>\n<row width="auto" gap="16px" no-stack>\n<col width="32px">\n<img src="" width="32" height="32" alt="Ico">\n</col>\n<col width="32px">\n<img src="" width="32" height="32" alt="Pic">\n</col>\n</row>\n<p>Low</p>\n</box>`),
  ends: email('<box style="padding: 20px">\n<p>Top</p>\n<box style="padding: 16px; background-color: #eeeeee">\n<p>One</p>\n<p>Two</p>\n</box>\n</box>\n<box style="padding: 20px">\n<p>Delta</p>\n</box>'),
  nested: email('<box style="padding: 20px">\n<p>Top</p>\n<box style="padding: 24px; background-color: #eeeeee">\n<p>One</p>\n<box style="padding: 16px; background-color: #cccccc">\n<p>Two</p>\n</box>\n</box>\n<p>Low</p>\n</box>'),
  empty: email('<box>\n<p>Top</p>\n#if($vip)\n<p>Yes</p>\n#else\n#end\n<p>Low</p>\n</box>'),
  padded: email('<box style="padding: 24px">\n<p>Top</p>\n<p>Mid</p>\n#if($vip)\n<p>Yes</p>\n#end\n</box>\n<box style="padding: 24px">\n<p>Delta</p>\n</box>'),
  long: email(`<box>\n<p>Alpha</p>\n${Array.from({ length: 24 }, (_, i) => `<p>T${i + 1}</p>`).join('\n')}\n<p>Gamma</p>\n</box>`),
  last: email('<box>\n<p>Top</p>\n<p>Mid</p>\n#if($vip)\n<p>Yes</p>\n#end\n</box>'),
};

// Where on a block, as shares of it, or px beside or below it.
const low = (of) => ({ of, x: [0.25, 0.75], y: [0.65, 1] });
const high = (of) => ({ of, x: [0.25, 0.75], y: [0, 0.35] });
const middle = (of) => ({ of, x: [0.3, 0.7], y: [0.44, 0.56] });
const rightEdge = (of) => ({ of, x: [0.84, 0.97], y: [0.3, 0.7] });
const leftEdge = (of) => ({ of, x: [0.03, 0.16], y: [0.3, 0.7] });
const beside = (of, from = 25, to = 110) => ({ of, x: [1, 1], right: [from, to], y: [0.3, 0.7] });
const under = (of, from, to) => ({ of, x: [0.25, 0.75], y: [1, 1], down: [from, to] });

/**
 * `how`: `rest` needs a pause (beside, on the middle), `tier` another device,
 * `also` a second block selected with it, `alt` a copy, `escape` takes it
 * back, `grown` how many containers it is meant to add.
 */
const add = (name, email, what, at, right, how = {}) => ({ name, email, add: what, at, right, ...how });
const move = (name, email, what, at, right, how = {}) => ({ name, email, move: what, at, right, ...how });
const side = { rest: true, grown: 3 };

/** The first 26 are the ones of v1.40.2 and v1.51.1 in docs/ux/findings.md. */
const GROUPS = {
  Lists: [
    add('New text under a text', 'list', 'Text', low('Beta'), /^section\(Title Alpha Beta \+ Gamma\) /),
    add('New picture above a title', 'list', 'Image', high('Title'), /^section\(\+ Title Alpha/),
    add('New button under the last text of a section', 'list', 'Button', low('Gamma'), /Gamma \+\) section\(Delta\)$/),
    move('Move a text up two places', 'list', 'Gamma', high('Alpha'), /^section\(Title Gamma Alpha Beta\) /),
    move('Move a text down two places', 'list', 'Alpha', low('Gamma'), /^section\(Title Beta Gamma Alpha\) /),
    move('Move a text to another section', 'list', 'Alpha', low('Delta'), /^section\(Title Beta Gamma\) section\(Delta Alpha\)$/),
    add('New text above a text', 'list', 'Text', high('Beta'), /^section\(Title Alpha \+ Beta Gamma\) /),
    add('New text under a title', 'list', 'Text', low('Title'), /^section\(Title \+ Alpha/),
    add('New text under a button', 'buttons', 'Text', { ...low('Alpha'), x: [0.3, 0.7] }, /^section\(Title Alpha \+ hr\(\) Beta\)$/),
    move('Move a text above a button', 'buttons', 'Beta', { ...high('Alpha'), x: [0.3, 0.7] }, /^section\(Title Beta Alpha hr\(\)\)$/),
  ],
  'Side by side': [
    add('New text beside a small picture', 'pics', 'Text', beside('Pic'), /^section\(Title row\(col\(Pic\) col\(\+\)\) Alpha Beta\)$/, side),
    add('New picture right of a title', 'list', 'Image', rightEdge('Title'), /^section\(row\(col\(Title\) col\(\+\)\) Alpha/, side),
    add('New picture left of a text', 'list', 'Image', leftEdge('Beta'), /Alpha row\(col\(\+\) col\(Beta\)\) Gamma/, side),
    move('Move a picture right of a text', 'pics', 'Pic', rightEdge('Beta'), /^section\(Title Alpha row\(col\(Beta\) col\(Pic\)\)\)$/, side),
    add('New picture beside a picture', 'pics', 'Image', beside('Pic'), /^section\(Title row\(col\(Pic\) col\(\+\)\) Alpha Beta\)$/, side),
    add('New picture after the last icon', 'icons', 'Image', beside('Pic', 15, 90), /^section\(Top row\(col\(Ico\) col\(Pic\) col\(\+\)\) Low\)$/, { rest: true, grown: 1 }),
    add('On a tablet: new text beside a picture', 'pics', 'Text', beside('Pic'), /^section\(Title row\(col\(Pic\) col\(\+\)\) Alpha Beta\)$/, { ...side, tier: 'tablet' }),
    add('On a phone: new text beside a picture', 'pics', 'Text', beside('Pic'), /^section\(Title row\(col\(Pic\) col\(\+\)\) Alpha Beta\)$/, { ...side, tier: 'mobile' }),
    add('On a phone: new text under a text', 'list', 'Text', low('Beta'), /^section\(Title Alpha Beta \+ Gamma\) /, { tier: 'mobile' }),
    add('On a phone: new text into the lower of two columns', 'cols', 'Text', low('Right'), /col\(Left\) col\(Right \+\)\) Low/, { tier: 'mobile' }),
  ],
  'Cards and columns': [
    add('New text into a card, under its texts', 'card', 'Text', low('Two'), /box\(One Two \+\) Low/),
    add('New text into a card, on top', 'card', 'Text', high('One'), /Top box\(\+ One Two\)/),
    add('New text below a card, not in it', 'card', 'Text', under('box', 3, 14), /box\(One Two\) \+ Low/),
    move('Move a picture into a card', 'card', 'Pic', low('Two'), /box\(One Two Pic\) Low\)$/),
    move('Move a text out of a card', 'card', 'One', high('Top'), /^section\(One Top box\(Two\)/),
    add('New text into the second column', 'cols', 'Text', low('Right'), /col\(Left\) col\(Right \+\)\) Low/),
    add('New text below the columns', 'cols', 'Text', high('Low'), /col\(Right\)\) \+ Low/),
    add('New text below the last card of a section', 'ends', 'Text', under('box', 2, 9), /box\(One Two\) \+\) section\(Delta\)$/),
    move('Columns change places', 'cols', 'Left', rightEdge('Right'), /row\(col\(Right\) col\(Left\)\)/, { rest: true }),
    add('New text into the inner of two cards', 'nested', 'Text', low('Two'), /box\(One box\(Two \+\)\) Low/),
    add('New text under the inner card, in the outer one', 'nested', 'Text', under('box#1', 2, 10), /box\(One box\(Two\) \+\) Low/),
  ],
  Conditions: [
    add('New text into the #if', 'cond', 'Text', low('Yes'), /#if Yes \+ #else No #end/),
    add('New text into the #else', 'cond', 'Text', low('No'), /#else No \+ #end Mid/),
    add('New text after #end', 'cond', 'Text', high('Mid'), /#end \+ Mid/),
    add('New text after an #end at the very end', 'last', 'Text', under('#end', 4, 16), /#end \+\)$/),
    move('Move the whole #if … #end up', 'last', '#if', high('Top'), /^section\(#if Yes #end Top Mid\)$/),
    move('Move the whole #if … #end down', 'cond', '#if', low('Low'), /^section\(Top Mid Low #if Yes #else No #end\)$/),
    move('Move a text into the #if', 'cond', 'Low', low('Yes'), /#if Yes Low #else No #end Mid\)$/),
    add('New text after an #end above the padding of its section', 'padded', 'Text', under('#end', 0, 12), /#end \+\) section\(Delta\)$/),
    add('New text into an empty #else', 'empty', 'Text', { of: '#else', x: [0.25, 0.75], y: [0.3, 0.7] }, /#if Yes #else \+ #end Low/),
    move('Move the #else over its #if', 'cond', '#else', { ...middle('Yes') }, /^section\(Top #if No #else Yes #end Mid Low\)$/),
    move('Move a text out of the #if', 'cond', 'Yes', high('Top'), /^section\(Yes Top #if #else No #end Mid Low\)$/),
  ],
  Sections: [add('New box between two sections', 'list', 'Box', under('section', -6, 6), /Gamma\) section\(\+?\) section\(Delta\)$/, { grown: 1 })],
  'On the way': [
    move('To the end of a long email, which scrolls', 'long', 'Alpha', low('Gamma'), /^section\(T1 .* T24 Gamma Alpha\)$/),
    move('Two texts at once', 'list', 'Alpha', low('Delta'), /^section\(Title Gamma\) section\(Delta Alpha Beta\)$/, { also: 'Beta' }),
    move('A copy, with Alt', 'list', 'Alpha', low('Gamma'), /^section\(Title Alpha Beta Gamma Alpha\) /, { alt: true }),
    move('Taken back with Escape', 'list', 'Alpha', low('Gamma'), /^section\(Title Alpha Beta Gamma\) section\(Delta\)$/, { escape: true }),
  ],
  // On purpose: a rest on the middle still combines.
  Combining: [
    add('New text on the middle of a text', 'list', 'Text', middle('Beta'), /^section\(Title Alpha (?!Beta \+)(?!\+ Beta)\S.* Gamma\) /, { rest: true, together: true }),
    add('New picture on the middle of a text', 'list', 'Image', middle('Beta'), /^section\(Title Alpha (?!Beta \+)(?!\+ Beta)\S.* Gamma\) /, { rest: true, together: true }),
    add('New button on the middle of a picture', 'pics', 'Button', middle('Pic'), /^section\(Title (?!Pic \+)(?!\+ Pic)\S.* Alpha Beta\)$/, { rest: true, together: true }),
    move('Move a picture onto the middle of a text', 'pics', 'Pic', middle('Beta'), /^section\(Title Alpha (?!Beta Pic)(?!Pic Beta)\S.*\)$/, { rest: true, together: true }),
  ],
};

export const TASKS = Object.entries(GROUPS).flatMap(([group, list]) => list.map((t) => ({ group, ...t })));
