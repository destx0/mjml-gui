/**
 * Emails that are as hard on an inspector as real ones are at their worst:
 * long, nested, and styled by everybody who ever touched them. Nothing here
 * says what the right answers are: the browser and a second parser do
 * (truth.mjs, edits.mjs). Every tag has a name of its own, `data-m`.
 */
import { random } from '../xray-bench/emails.mjs';

const WORDS = 'plan offer letter income saving review choice market option payment annual family future health travel garden winter summer silver golden simple secure monthly account'.split(' ');
const COLORS = ['#1A2B3C', '#0b3d2e', '#fff', 'white', 'RED', '#C00000', 'rgb(10, 102, 64)', 'rgba(20,30,40,.5)', 'hsl(210, 50%, 40%)', 'rebeccapurple', '#eed', '#00000080', 'transparent', 'currentColor', 'inherit'];
const LENGTHS = ['0', '0px', '4px', '8px', '10px', '12px', '16px', '1em', '5%', '2.5px', '-4px', 'auto'];
const FONTS = ['Arial, Helvetica, sans-serif', "'Segoe UI', Arial, sans-serif", 'Georgia, serif', "'Trebuchet MS',Tahoma,sans-serif"];
const CLASSES = ['btn', 'cta', 'lead', 'card', 'muted', 'head', 'foot', 'col', 'stack', 'hero', 'w-full', 'sm:p-4', 'w-1/2', 'Text', 'text', 'is-on', 'x1', 'x2', 'x3', 'x4'];

/** A property and a value for it, often as a shorthand, sometimes wrong. */
function declaration(r, { attr = false, velocity = false } = {}) {
  const len = (list = LENGTHS) => r.pick(list);
  const room = () => len(LENGTHS.filter((v) => v !== 'auto' && v[0] !== '-'));
  const color = () => r.pick(COLORS);
  const sides = (of) => Array.from({ length: r.int(1, 4) }, of).join(' ');
  const side = r.pick(['top', 'right', 'bottom', 'left']);
  const line = () => `${r.pick(['1px', '2px', '3px', 'thin'])} ${r.pick(['solid', 'dashed', 'none'])} ${color().replace('inherit', 'red')}`;
  const all = [
    () => ['color', color()],
    () => ['color', color()],
    () => ['background', r.pick([color(), `${color().replace('inherit', 'blue')} url(pic1.gif) no-repeat center`, 'none', "url('data:image/gif;base64,R0lGODlhAQABAIAAAMLCwgAAACwAAAAAAQABAAACAkQBADs=') #eee"])],
    () => ['background-color', color()],
    () => ['font', r.pick(['bold 14px/20px Arial, sans-serif', 'italic 400 1em/1.4 Georgia,serif', '16px Arial', `12px/18px ${r.pick(FONTS)}`])],
    () => ['font-size', r.pick(['12px', '14px', '18px', '1.2em', '110%', 'small', '0.9rem', '13.5px'])],
    () => ['font-weight', r.pick(['bold', '400', '700', 'normal', 'bolder'])],
    () => ['font-family', r.pick(FONTS)],
    () => ['line-height', r.pick(['20px', '1.5', '140%', 'normal', '24px'])],
    () => ['margin', sides(() => len())],
    () => [`margin-${side}`, len()],
    () => ['padding', sides(room)],
    () => [`padding-${side}`, room()],
    () => ['border', r.pick([line(), '0', 'none'])],
    () => [`border-${side}`, line()],
    () => ['border-color', color()],
    () => ['border-width', sides(() => r.pick(['0', '1px', '3px']))],
    () => ['border-radius', r.pick(['4px', '8px 0', '50%', '0 8px 8px 0 / 4px'])],
    () => ['text-align', r.pick(['left', 'center', 'right', 'justify'])],
    () => ['text-decoration', r.pick(['none', 'underline', 'underline dotted red', 'line-through'])],
    () => ['text-transform', r.pick(['uppercase', 'none', 'capitalize'])],
    () => ['letter-spacing', r.pick(['1px', 'normal', '.05em'])],
    () => ['vertical-align', r.pick(['top', 'middle', 'baseline'])],
    () => ['display', r.pick(['block', 'inline-block', 'block', 'inline'])],
    () => ['width', r.pick(['100%', '240px', 'auto', '50%', 'calc(100% - 20px)'])],
    () => ['max-width', r.pick(['600px', '100%', 'none'])],
    () => ['height', r.pick(['auto', '20px', '40px'])],
    () => ['white-space', r.pick(['nowrap', 'normal'])],
    () => ['opacity', r.pick(['1', '.8'])],
    () => ['list-style', r.pick(['none', 'square inside', 'disc'])],
    () => ['overflow', r.pick(['hidden', 'visible', 'hidden auto'])],
    // Only Outlook reads these; the last ones nobody.
    () => ['mso-line-height-rule', 'exactly'],
    () => ['mso-padding-alt', '0px 4px'],
    () => ['-webkit-text-size-adjust', '100%'],
    () => ['colr', 'red'],
    () => ['color', r.pick(['#12', 'redd', '12px'])],
    () => ['padding', r.pick(['-4px', '4', 'auto'])],
  ];
  if (velocity && attr) all.push(() => ['color', '$tone'], () => ['background-color', '${deep.tone}'], () => ['width', '$!{wide}px'], () => ['padding', '4px ${wide}px'], () => ['color', '#if($vip)#0A6640#else#9B1C1C#end'], () => ['color', '$map.get("tone")']);
  let [name, value] = r.pick(all)();
  const important = r.maybe(attr ? 0.06 : 0.15);
  if (r.maybe(0.05)) name = name.toUpperCase();
  return { name, value, important };
}

const print = (r, d, tight) => `${d.name}${tight ? ':' : r.pick([':', ': ', ': ', ' : '])}${d.value}${d.important ? r.pick([' !important', '!important', ' ! important', ' !IMPORTANT']) : ''}`;

/** What is in a `style`: on one line, on several, with notes, with the last stop or without. */
function styleText(r, velocity) {
  const list = Array.from({ length: r.pick([1, 1, 2, 2, 3, 4, 6]) }, () => print(r, declaration(r, { attr: true, velocity }), r.maybe(0.5)));
  if (r.maybe(0.05)) list.splice(r.int(0, list.length), 0, '/* color: lime; */');
  if (r.maybe(0.03)) list.splice(r.int(0, list.length), 0, '/* checked by QA */');
  const way = r.pick(['; ', ';', ';', ' ; ', ';\n      ']);
  return `${r.maybe(0.1) ? ' ' : ''}${list.join(way)}${r.maybe(0.6) ? ';' : ''}${r.maybe(0.05) ? ' ;' : ''}`.replace(/\*\/;/g, '*/');
}

const cls = (name) => `.${name.replace(/[:/]/g, '\\$&')}`;
function selector(r) {
  const c = () => cls(r.pick(CLASSES));
  const t = () => r.pick(['td', 'p', 'a', 'table', 'span', 'div', 'h1', 'h2', 'li', 'TD', 'strong', 'img']);
  const one = r.pick([
    c, c, c, c, t, () => `${t()}${c()}`, () => `${c()}${c()}`, () => `${c()} ${t()}`, () => `${t()} ${c()}`, () => `${c()} > ${t()}`, () => `${c()}>${c()}`,
    () => `${t()} + ${t()}`, () => `${t()} ~ ${c()}`, () => `#id${r.int(1, 30)}`, () => `#id${r.int(1, 30)} ${t()}`, () => `${t()}[class~="${r.pick(CLASSES)}"]`, () => `[class*="${r.pick(['bt', 'lea', 'x'])}"]`, () => 'a[href^="https"]',
    () => `td[align=center]`, () => `a[x-apple-data-detectors]`, () => `${t()}:first-child`, () => `${t()}:last-child`, () => `tr:nth-child(2n+1) ${t()}`, () => `td:nth-child(${r.int(1, 3)})`, () => `${t()}:not(${c()})`, () => `${c()}:hover`, () => `a:link`, () => `a:visited`, () => `${t()}:only-child`,
    () => `:is(${c()}, ${t()})`, () => `:where(${c()}) ${t()}`, () => '*', () => `.ExternalClass *`, () => `u + .body ${c()}`, () => `[data-ogsc] ${c()}`, () => `#outlook a`, () => `body ${t()}`, () => `table table ${t()}`, () => `${c()}::before`, () => `${t()}:empty`, () => `p:nth-of-type(2)`, () => `tr > td > ${t()}`, () => `tbody ${t()}`, () => `table > tr`,
  ])();
  return one;
}

function sheet(r, rules, velocity) {
  const out = [];
  const tight = r.maybe(0.3);
  const rule = (pad = '') => {
    const names = Array.from({ length: r.pick([1, 1, 1, 2, 3]) }, () => selector(r));
    const list = Array.from({ length: r.pick([1, 2, 2, 3, 5]) }, () => print(r, declaration(r), tight));
    if (r.maybe(0.06)) list.splice(r.int(0, list.length), 0, '/* margin: 3px; */');
    if (r.maybe(0.04)) list.push('content: "a;b}c"');
    const body = list.join('; ').replace(/\*\/;/g, '*/');
    if (tight) return `${names.join(',')}{${body.replace(/; /g, ';')}}`;
    if (r.maybe(0.5)) return `${pad}${names.join(r.pick([', ', ',\n' + pad]))} { ${body}${r.maybe(0.7) ? ';' : ''} }`;
    return `${pad}${names.join(', ')} {\n${body.split('; ').map((w) => `${pad}  ${w}`).join(';\n')}${r.maybe(0.8) ? ';' : ''}\n${pad}}`;
  };
  for (let i = 0; i < rules; i++) {
    if (r.maybe(0.05)) out.push(r.pick(['/* ---- buttons { old } ---- */', '/* .gone { color: red } */', "@font-face { font-family: 'Brand'; src: url(brand.woff2) format('woff2'); }", '@keyframes in { from { opacity: 0 } to { opacity: 1 } }', '@import url("more.css");', '@charset "utf-8";']));
    const at = r.next();
    if (at < 0.12) out.push(`@media ${r.pick(['only screen and (max-width: 600px)', 'screen and (max-width:480px)', '(min-width: 601px)', 'print', '(prefers-color-scheme: dark)', 'screen', 'only screen and (min-width:320px) and (max-width:900px)', 'all and (max-width: 600px), print'])} {\n${Array.from({ length: r.int(1, 4) }, () => rule('  ')).join('\n')}\n}`);
    else if (at < 0.15) out.push(`@supports (${r.pick(['display: grid', 'display: nothing'])}) { ${rule()} }`);
    else if (at < 0.16) out.push(`@media screen { @media (max-width: 600px) { ${rule()} } }`);
    else if (velocity && !tight && at < 0.19) out.push(r.pick([`#if($vip)\n${rule()}\n#end`, `#if($none)\n${rule()}\n${rule()}\n#{else}\n${rule()}\n#end`, `## only for members\n${rule()}`, `#*\n .gone { color: red }\n*#\n${rule()}`]));
    else out.push(rule());
  }
  return out.join(tight ? '' : r.pick(['\n', '\n\n']));
}

export function makeHard({ seed = 1, size = 400, velocity = false, rules = 90, newline = '\n', old = false } = {}) {
  const r = random(seed * 7919 + 13);
  let count = 0;
  let id = 0;
  const words = (n) => Array.from({ length: n }, () => r.pick(WORDS)).join(' ');
  const text = (n = r.int(1, 5)) => {
    const w = `${words(n)} w${count}`;
    const v = velocity ? [` $name`, ` $!{deep.word}`, ' #if($vip)yes#{else}no#end', ` $price.format("a>b")`, ' $5 off #1'] : [];
    return w + (r.maybe(0.3) ? r.pick([' &amp; more', ' caf&eacute;', '&nbsp;&nbsp;', ' &copy; 2026', ' &lt;b&gt;', ' “quoted” – dash', ' 日本語 🎉', ' &#8202;', ' a & b', '\n      on two lines', ...v, ...v]) : '');
  };
  /** The attributes of a tag, in the many ways they are written. */
  const attrs = (more = [], { style = 0.6, klass = 0.5 } = {}) => {
    const list = [`data-m="m${++count}"`, ...more];
    if (r.maybe(klass)) {
      const names = [...new Set(Array.from({ length: r.pick([1, 1, 2, 3]) }, () => r.pick(CLASSES)))];
      if (velocity && r.maybe(0.06)) names.push('${kind}');
      list.push(names.length === 1 && !/[/:$]/.test(names[0]) && r.maybe(0.1) ? `class=${names[0]}` : `class="${names.join(r.pick([' ', ' ', '  ']))}"`);
    }
    if (r.maybe(style)) {
      const s = styleText(r, velocity);
      const q = s.includes("'") || s.includes('"') ? '"' : r.pick(['"', '"', "'"]);
      list.push(`${r.pick(['style', 'style', 'style', 'STYLE'])}${r.maybe(0.05) ? ' = ' : '='}${q}${/\$map/.test(s) ? s : s.replace(/"/g, '&quot;')}${q}`);
    }
    if (id < 30 && r.maybe(0.15)) list.push(`id="id${++id}"`);
    if (velocity && r.maybe(0.03)) list.push(r.pick(['#if($vip)title="yes"#end', '$!extra']));
    for (let i = list.length - 1; i > 0; i--) {
      const j = r.int(0, i);
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list.join(r.maybe(0.06) ? '\n    ' : ' ');
  };
  const inline = (deep = 0, linked = false) => {
    const way = r.next();
    if (way < 0.45 || deep > 2) return text();
    const el = r.pick(['span', 'b', 'strong', 'em', 'a', 'a', 'font', 'i', 'u', 'sup', 'SPAN'].filter((t) => !linked || t !== 'a'));
    const own = el === 'a' ? [`href="https://example.com/${count}?a=1&amp;b=2"`, ...(r.maybe(0.2) ? ['x-apple-data-detectors="true"'] : [])] : el === 'font' ? [r.pick(['color="#C00000"', 'face="Arial"', 'size="2"', 'color=red'])] : [];
    return `${text()} <${el} ${attrs(own)}>${inline(deep + 1, linked || el === 'a')}</${el}>${r.maybe(0.4) ? ` ${text()}` : ''}${r.maybe(0.1) ? '<br>' : ''}`;
  };
  const img = () => `<img ${attrs(['src="pic1.gif"', ...(r.maybe(0.7) ? [`alt="${words(2)}"`] : []), `width="${r.pick([20, 60, 120])}"`, ...(r.maybe(0.5) ? ['height=20'] : []), ...(r.maybe(0.5) ? ['border="0"'] : [])])}${r.pick(['>', ' />', '/>'])}`;

  function block(depth) {
    const many = (n = r.int(1, 3)) => Array.from({ length: n }, () => block(depth + 1)).join('\n');
    const leaf = [
      () => `<p ${attrs()}>${inline()}</p>`,
      () => `<p ${attrs()}>${inline()}</p>`,
      () => {
        const h = r.int(1, 3);
        return `<h${h} ${attrs()}>${inline()}</h${h}>`;
      },
      () => img(),
      () => `<div ${attrs()}>${inline()}</div>`,
      () => `<hr ${attrs()}>`,
      () => `<ul ${attrs(['type="disc"'])}>\n${Array.from({ length: r.int(1, 4) }, () => `<li ${attrs()}>${inline()}${r.maybe(0.7) ? '</li>' : ''}`).join('\n')}\n</ul>`,
      () => `<a ${attrs(['href="https://example.com/go"', 'target="_blank"'])}>${text(2)}</a>`,
      () => `<center ${attrs()}>${inline()}</center>`,
      () => text(),
      () => `<blockquote ${attrs()}>${text()}</blockquote>`,
      () => `<div ${attrs()}>&nbsp;</div>`,
      () => `<!-- <p class="btn">not here</p> ${words(2)} -->\n<p ${attrs()}>${text()}</p>`,
      () => `<!--[if mso]><table ${attrs(['width="600"'])}><tr><td ${attrs()}><![endif]-->\n<div ${attrs()}>${inline()}</div>\n<!--[if mso]></td></tr></table><![endif]-->`,
      () => `<!--[if !mso]><!--><div ${attrs()}>${inline()}</div><!--<![endif]-->`,
    ];
    if (velocity)
      leaf.push(
        () => `#if($vip)\n<p ${attrs()}>${inline()}</p>\n#else\n<div ${attrs()}>${inline()}</div>\n#end`,
        () => `#if($none)<p ${attrs()}>${inline()}</p>#elseif($vip && $count > 2)<p ${attrs()}>${inline()}</p>#end`,
        () => `#foreach($row in $rows)\n<div ${attrs()}>$row.label <span ${attrs()}>$!row.value</span></div>\n#end`,
        () => `#set($html = "<b>no tag</b>")\n<p ${attrs()}>$html ${text()}</p>`,
        () => `<table ${attrs()}>#foreach($row in $rows)<tr ${attrs()}><td ${attrs()}>$row.label</td><td ${attrs()}>${text()}</td></tr>#end</table>`,
      );
    if (depth >= 7 || r.maybe(depth < 2 ? 0.15 : 0.5)) return r.pick(leaf)();
    return r.pick([
      () => {
        const rows = Array.from({ length: r.int(1, 3) }, () => {
          const cells = Array.from({ length: r.pick([1, 1, 2, 3]) }, () => `<${count % 11 ? 'td' : 'th'} ${attrs([...(r.maybe(0.3) ? [r.pick(['bgcolor="#F4F6F8"', 'BGCOLOR=#eeeeee', 'bgcolor="navy"'])] : []), ...(r.maybe(0.3) ? [`width="${r.pick(['50%', '200', '33%'])}"`] : []), ...(r.maybe(0.3) ? [`align="${r.pick(['left', 'center', 'right'])}"`] : []), ...(r.maybe(0.3) ? [`valign="${r.pick(['top', 'middle'])}"`] : [])], { style: 0.7 })}>\n${many(r.int(1, 2))}\n@@`);
          return `<tr ${attrs([], { style: 0.2, klass: 0.2 })}>\n${cells.map((c) => c.replace(/@@$/, c.startsWith('<td') ? (r.maybe(0.06) ? '' : '</td>') : '</th>')).join('\n')}\n</tr>`;
        });
        const body = r.maybe(0.3);
        return `<table ${attrs([`cellpadding="${r.pick([0, 0, 4])}"`, `cellspacing="${r.pick([0, 0, 2])}"`, `border="${r.pick([0, 0, 1])}"`, ...(r.maybe(0.6) ? ['width="100%"'] : []), ...(r.maybe(0.3) ? ['align="center"'] : []), ...(r.maybe(0.5) ? ['role=presentation'] : [])])}>\n${body ? `<tbody ${attrs([], { style: 0.1, klass: 0.1 })}>\n` : ''}${rows.join('\n')}${body ? '\n</tbody>' : ''}\n</table>`;
      },
      () => `<div ${attrs(r.maybe(0.2) ? ['align="center"'] : [])}>\n${many()}\n</div>`,
      () => `<div ${attrs(r.maybe(0.3) ? ['dir="rtl"'] : [])}>\n${many()}\n</div>`,
      () => `<!--@@SEC:${words(1).toUpperCase()}:START@@-->\n<div ${attrs()}>\n${many()}\n</div>\n<!--@@SEC:END@@-->`,
    ])();
  }
  const style = sheet(r, rules, velocity);
  const second = sheet(r, Math.round(rules / 4), velocity);
  const body = [];
  while (count < size) body.push(block(1));
  const late = r.maybe(0.6) ? `<style>\n${sheet(r, 4, false)}\n</style>\n` : '';
  const source = `${velocity ? '#set($own = "x > y")\n## a letter\n' : ''}${old ? '' : `<!DOCTYPE html${r.pick(['', ' PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"'])}>\n`}<html xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" lang="en">
<head>
<meta charset="utf-8">
<title>${words(3)} &amp; <b>${words(1)}</b></title>
<!--[if mso]><xml><o:OfficeDocumentSettings><o:AllowPNG/></o:OfficeDocumentSettings></xml><style>td { mso-line-height-rule: exactly }</style><![endif]-->
<style type="text/css">
${style}
</style>
<style>${r.maybe(0.5) ? `<!--\n${second}\n-->` : second}</style>
</head>
<body ${attrs(['bgcolor="#F4F6F8"'], { klass: 0 }).replace('data-m', 'class="body" data-m')}>
${body.slice(0, body.length >> 1).join('\n')}
${late}${body.slice(body.length >> 1).join('\n')}
</body>
</html>
`.replace(/\n/g, newline);
  return { source, count, ...(velocity ? { data: { name: 'Ann & Bo', vip: true, count: 3, tone: '#6D28D9', wide: 24, kind: 'lead', extra: 'lang="en"', deep: { tone: '#FFF7E6', word: 'deep' }, map: { tone: '#123456' }, price: {}, rows: [{ label: 'One', value: 1 }, { label: 'Two', value: 2 }, { label: 'Three' }] } } : {}) };
}
