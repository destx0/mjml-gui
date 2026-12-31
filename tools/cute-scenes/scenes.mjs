/**
 * The drawings on empty screens (`src/ui/kit/Scene.svelte`), made with the
 * cute-icon skill (github.com/nilbuild/cute-icon, MIT). Change one here, then:
 *
 *   node ~/.claude/skills/cute-icon/src/studio.mjs check tools/cute-scenes/scenes.mjs
 *   node ~/.claude/skills/cute-icon/src/studio.mjs look tools/cute-scenes/scenes.mjs --out look.png
 *   node ~/.claude/skills/cute-icon/src/studio.mjs save tools/cute-scenes/scenes.mjs src/ui/kit/scenes --force
 */
export default ({ A, B, C, DL, E, H, L, P, R, T, clip, face, flat, hrt, k, mints, own, pinks, poly, spark }) => {
  const pale = '#EEF2FC';
  /** A small email: a picture on top, two lines under it. */
  const letter = (x, y, colour, turn = 0) => T(`translate(${x} ${y}) rotate(${turn})`, R(-11.5, -16, 23, 34, 4, pale), flat(-7.5, -12, 15, 8, 2.2, colour), L('M-6 1.5h12M-6 7.5h7', k.fogD, 2.8));
  const brick = (x, y, w, colour, dark) => [...Array(Math.round(w / 13))].map((_, i, all) => flat(x + (w / all.length) * (i + 0.5) - 4, y - 4, 8, 7, 2.4, dark)).join('') + R(x, y, w, 17, 4.5, colour);
  const shield = 'M29.700 5.400Q32 3.700 34.300 5.400C40 9.500 46 11.300 53.300 11.700Q56.800 12 57 15.500C58 36.500 51 51 34.900 59.100Q32 60.500 29.100 59.100C13 51 6 36.500 7 15.500Q7.200 12 10.700 11.700C18 11.300 24 9.500 29.700 5.400Z';
  const bubble = 'M17 13H45C54 13 59 18.500 59 27V35C59 43.500 54 49 45 49H29L18.500 58C16.500 59.700 14.500 58.800 14.500 56.300V48.700C8 47.500 4 42.500 4 35V27C4 18.500 8.500 13 17 13Z';
  const query = (x, y, s, f) => T(`translate(${x} ${y}) scale(${s})`, L('M-4.500-4.500C-4.500-11 5-11 5-4.500C5-0.500 0 0 0 4.500', f, 4.2), C(0, 11, 2.7, f));

  return {
    cute: {
      // Letters hop out of the folder to be seen, and tuck themselves in again.
      folder: [2, { front: '0|12 h1.04|24 h.84 ~o|66 h.84 ~i|78 h1.05|88 h.98|100', one: '0|14 y2|32 y-11 r-9 ~o|44 y-8 r-6|64 y-8 r-6 ~i|78 y1|100', two: '0|20 y2|40 y-13 r9 ~o|52 y-9 r6|66 y-9 r6 ~i|80 y1|100', love: '0 y8 s.3|38 y8 s.3|52 o1 y-3 s1.15 ~o|66 o1 y-7 s1|76 y-9 s.7|100 y8 s.3', blink: '0|14 h.7|30 y-1.5 h1.15|56 y-1.5 h1.1|68 h.5|88 h.5|96|100' }, [
        P('M4 18C4 12.500 7 9.500 12.500 9.500H21C24 9.500 25.900 10.600 27.600 12.900L28.400 14C29.700 15.700 30.900 16.300 33 16.300H51.500C57 16.300 60 19.300 60 24.800V46H4Z', k.sunD),
        H('love', 32, 8, hrt(32, 6, 0.9, k.berry)),
        A('two', 44, 50, letter(43, 25, own(k.sky), 7)), A('one', 20, 50, letter(22, 25, own(k.coral), -7)),
        A('front', 32, 59, R(3, 28, 58, 31.500, 10.500, k.sun), face(32, 42, { gap: 9, s: 1.1 }))]],

      // Lines of code are typed one by one, and the email beside them comes to life.
      studio: [2.1, { a: '0|6 ~s|7 o0 d100|10 d100 ~l|22 ~l|100', b: '0|6 ~s|7 o0 d100|21 o0 d100 ~s|22 d100 ~l|33|100', c: '0|6 ~s|7 o0 d100|32 o0 d100 ~s|33 d100 ~l|44|100', d: '0|6 ~s|7 o0 d100|43 o0 d100 ~s|44 d100 ~l|54|100', mail: '0|10 y2 h.96|24|54 y1.5 h.93 w1.03|68 y-8 r4 ~o|80 y1 h.95 w1.03|90 y-1|100', hero: '0|8 ~i|14 s.05 ~s|15 s.05 o0|57 s.05 o0 ~s|58 s.05 ~o|72 s1.12|82|100', pop: '0 s.5|66 s.5|74 o1 s1 ~o|86 o1 s1.15|96 s1.2|100 s.5', blink: '0|10 x-1.8|26 x-1 y-.8|44 x-1.8 y.8|56 h.2|66 h.5|88 h.5|96|100' }, [
        B(R(2, 6, 47, 45, 8.5, k.plum), P('M2 4H50V16H2Z', '#8577CC')), C(9, 11.2, 2, k.coral), C(15.4, 11.2, 2, k.sun), C(21.8, 11.2, 2, k.mint),
        A('a', 10, 23, DL('M10 23h12', k.pink, 3.6)), A('b', 14, 30, DL('M14.500 30.200h11', k.sky, 3.6)), A('c', 14, 37, DL('M14.500 37.400h7', k.sun, 3.6)), A('d', 10, 44, DL('M10 44.600h12', k.mint, 3.6)),
        H('pop', 46, 34, L('M61 19l2.500-3.500M29 19l-2-3M45 13.500V9.500', k.sunD, 3.2)),
        A('mail', 46, 60, R(29.500, 20, 32, 40.500, 6.500, pale), A('hero', 45.5, 30.5, B(R(34, 24.500, 23, 12.500, 3.200, own(k.coral)), C(51.5, 29, 2.4, '#FFE27A'), P('M33 39L40 30.500Q42 28.500 44 30.500L52 39Z', '#FFB3A6'))), face(45.500, 45, { ...pinks, gap: 6.4, s: 0.95, bx: 3 }), flat(39.500, 54, 12, 3, 1.5, k.fogD))]],

      // Crop corners take hold of a picture, pull it straight, and the sun comes up in it.
      image: [2, { pic: '0|12 r-7 s.94|30 r-9 s.94|44 r3 s1.02 ~o|56 r-1|68|100', grab: '0 s1.18|14 s1.18|26 o1 s1.03|34 o1 s.98|48 o1 s1.02|58 o1 s1.02|70 s1.14|100 s1.18', sun: '0|14 y3|30 y20 ~s|44 y20 ~o|62 y-3|74|100', cloud: '0|18 x-3|56 x9 ~o|84 x-1|100', shut: '0 s.4|64 s.4|72 o1 s1 ~o|84 o1 s1.15|94 s1.2|100 s.4', blink: '0|14 h.8|28 x1.5 y-1|44 h1.15|60 y-1.5 h1.15|68 h.5|88 h.5|96|100' }, [
        A('pic', 32, 33, R(6, 9, 52, 47, 9, pale), clip(R(10.500, 13.500, 43, 38, 5.500, '#fff'), P('M8 11H56V54H8Z', k.sky), A('sun', 43, 23, C(43, 23, 6, own(k.sun))), A('cloud', 19, 22, P('M14 26C10 26 9.500 20.800 13.500 20.300C14 15.500 20.500 15 22.500 18.300C26 16.500 29 19 28 21.800C30.700 22.300 30.300 26 27.500 26Z', '#F2FAFF')), P('M26 56L42 37.500Q46 33.500 50 37.500L66 56Z', '#2BBF93'), P('M-2 60C6 40 14 32 23.500 32S41 40 49 60Z', k.mintD)), face(24, 42, { ...mints, gap: 6.4, s: 0.95, bx: 2.8 })),
        H('shut', 32, 32, spark(57, 11, 1, k.sun), spark(6, 53, 0.7, k.pinkD)),
        H('grab', 32, 33, L('M3 15V9.500Q3 6 6.500 6H12M52 6H57.500Q61 6 61 9.500V15M61 50V55.500Q61 59 57.500 59H52M12 59H6.500Q3 59 3 55.500V50', k.berry, 4))]],

      // Two bricks jump, turn in the air and click back onto the one that holds them.
      component: [2, { left: '0|10 y1|32 y-15 r-16 ~o|38 y-15 r-14 ~i|50 y0|56 y2|66 y-1|100', right: '0|24 y1|46 y-17 r18 ~o|52 y-17 r15 ~i|64 y0|70 y2|80 y-1|100', base: '0|46|54 h.9 w1.03|60 h1.01|68 h.88 w1.04|80 h1.03|90|100', click: '0 s.6|64 s.6|70 o1 s1 ~o|82 o1 s1.1|92 s1.15|100 s.6', blink: '0|12 h1.1|30 x-1.5 y-2 h1.15|46 x1.5 y-2 h1.15|54 h.1|60 h1.1|68 h.1|76 h.5|90 h.5|97|100' }, [
        H('click', 32, 32, L('M2.500 30L-1 27.500M61.500 30L65 27.500M32 12V7.500', k.sunD, 3.6)),
        A('base', 32, 59, [0, 1, 2, 3].map((i) => flat(9 + i * 12.700, 31, 8, 7, 2.4, k.blueD)).join(''), R(4, 35, 56, 24.500, 7, k.blue), face(32, 45.5, { ...pinks, gap: 9, s: 1.1 })),
        A('right', 46, 34, brick(33, 19, 24, own(k.sun), own(k.sunD))), A('left', 18, 34, brick(7, 19, 24, own(k.coral), own(k.coralD)))]],

      // The glass goes over the page, up and down, finds nothing and wonders.
      search: [2.1, { glass: '0|10 x2 y1|26 x-13 y-9 r-6 ~o|32 x-13 y-9 r-6|46 x3 y-7 r3 ~o|60 x-8 y4 r-3 ~o|72 r4|80 r-4|90 r2|100', page: '0|26|34 r-2|48 r1.5|62 r-1|74|100', ask: '0 y7 s.2|66 y7 s.2|75 o1 y-1 s1.15 r8 ~o|82 o1 r-6|92 o1 r3|99 s.4|100 y7 s.2', blink: '0|12 x-1.5|28 x-1.8 y-1.2|44 x1.8 y-1|60 x-1 y1.6|68 h.1|74 x1.8 y-1.8 h1.15|92 x1.8 y-1.8 h1.1|98|100' }, [
        A('page', 24, 58, R(5, 5, 37, 50, 7, pale), flat(11, 11.500, 25, 10, 3, k.pink), L('M12.500 29.500h22M12.500 37h9M12.500 44.500h7', k.fogD, 3.4)),
        A('glass', 40, 38, L('M50.500 50.500L58 58', k.grapeD, 8), C(39.500, 38.500, 17, k.grape), C(39.500, 38.500, 12.600, '#D6F0FF'), face(39.500, 37, { gap: 5.6, s: 0.92, bx: 2 })),
        H('ask', 55, 18, query(54, 11, 0.95, own(k.orange)))]],

      // An envelope in a detective's hat follows the clues with its glass.
      detective: [2.1, { hat: '0|12 y1|24 y-7 r-9 ~o|36 y1.5|44|74 y1|82 y-5 r7 ~o|92 y1|100', box: '0|14 h.97|26 h1.02|38 h.95 w1.02|48|76 h.97|86 h1.02|100', glass: '0|14 x2 y2 r6|34 x-13 y-14 r-24|46 x-34 y-13 r-48 ~o|54 x-34 y-13 r-42|70 x-13 y-15 r-20|84 x2 y1 r6|94|100', clue: '0 s.3|40 s.3|48 o1 s1.1|78 o1 s1|88 s.5|100 s.3', clue2: '0 s.3|58 s.3|66 o1 s1.1|82 o1 s1|92 s.5|100 s.3', blink: '0|14 x1.5|34 x1 y-1.6 h1.1|50 x-1.8 y-1.6 h1.1|66 x1 y-1.6 h1.1|74 h.1|80 h.5|92 h.5|98|100' }, [
        A('box', 32, 60, P('M13 22H51C57.500 22 60.500 25 60.500 31.500V50C60.500 57 57 60.500 50 60.500H14C7 60.500 3.500 57 3.500 50V31.500C3.500 25 6.500 22 13 22Z', k.sky), P('M13 22H51C56 22 59 23.800 60 27.300L38 41.500Q32 45 26 41.500L4 27.300C5 23.800 8 22 13 22Z', '#A9DEFF'), face(24.5, 48.5, { ...pinks, gap: 7.8, s: 1, bx: 3.4 })),
        H('clue', 18, 32, C(18, 32.500, 2.6, k.berry)), H('clue2', 37, 33, C(37, 33, 2.6, k.berry)),
        A('hat', 32, 24, B(P('M16 23C15 9 19 4 25 4C28 4 29.500 6 32 6S36 4 39 4C45 4 49 9 48 23Z', k.brown), P('M10 15Q32 11.500 54 15V24H10Z', k.brownD)), P('M8 25.500C4.500 25.500 4 21.500 7.500 20.800C15 19.300 23 18.800 32 18.800S49 19.300 56.500 20.800C60 21.500 59.500 25.500 56 25.500C48 24.300 40 24 32 24S16 24.300 8 25.500Z', k.brown), ''),
        A('glass', 51, 50, L('M57 54.500L61.500 60.500', k.orangeD, 5.6), C(52, 46.500, 9.6, k.orange), C(52, 46.500, 6.2, '#E4F6FF'))]],

      // Two tracking pixels fly at the shield, and bounce off.
      shield: [2, { one: '0 x-18 y-14|6 x-16 y-12 o1|24 x4 y1 r90 o1 ~o|44 x-12 y12 r-60 o1|54 x-18 y26 r-90|100 x-18 y-14', two: '0 x18 y-14|30 x18 y-14|36 x16 y-12 o1|52 x-4 y1 r-90 o1 ~o|72 x12 y12 r60 o1|82 x18 y26 r90|100 x18 y-14', guard: '0|20|27 x4 r5 ~o|40|48|55 x-4 r-5 ~o|70|80 s1.05|92|100', tick: '0 d100|70 d100 ~s|71 o1 d100 ~o|82 o1|92 o1|100 d100', blink: '0|10 x-1.6 h1.1|25 h.1|34 x1.6 h1.1|53 h.1|62 h1.1|70 h.5|90 h.5|97|100' }, [
        A('guard', 32, 58, B(P(shield, k.mint), P('M32 0H66V64H32Z', '#25BC8E')), H('tick', 32, 47, DL('M26 47.500l4.500 4.500 8-8.500', '#F2FFFA', 4.4)), face(32, 29, { ...mints, gap: 9, s: 1.15 })),
        H('one', 4, 24, flat(0, 20, 9, 9, 2.2, own(k.coral))), H('two', 60, 24, flat(55, 20, 9, 9, 2.2, own(k.coral)))]],

      // A name badge swings on its ribbon: nobody's name is on it.
      badge: [2, { swing: '0|12 r-8|30 r12 ~o|48 r-9|64 r6|80 r-3|100', name: '0|24 ~i|34 s.05 ~s|35 s.05 o0|80 s.05 o0 ~s|81 s.05|92|100', ask: '0 s.1|34 s.1 ~s|35 s.1 o1 ~o|46 s1.2 o1|54 o1|62 r12 o1|70 r-10 o1|76 o1 ~i|80 s.1 o1 ~s|81 s.1|100 s.1', clip: '0|14 h.94|32 h1.05|50|100', blink: '0|14 x-1.6|32 x1.6 h1.15|46 y1.8 h1.1|70 y1.8 h1.1|78 h.1|88|100' }, [
        A('swing', 32, 3, L('M32 17C24 13 20.500 8.500 22 5C24 0.500 40 0.500 42 5C43.500 8.500 40 13 32 17Z', k.berry, 5), R(8, 17.500, 48, 43, 9, k.grape), A('clip', 32, 22, R(25.500, 13.500, 13, 9.500, 3.500, k.fogD)), P('M17 24H47Q51.500 24 51.500 28.500V51.500Q51.500 56 47 56H17Q12.500 56 12.500 51.500V28.500Q12.500 24 17 24Z', pale), face(32, 32.500, { ...pinks, gap: 8.4, s: 1.05 }), A('name', 32, 49, L('M22.500 49.500h19', k.fogD, 4)), H('ask', 32, 49.500, query(32, 48.300, 0.42, own(k.orangeD))))]],

      // The pin hops across the map to look for a trail.
      route: [2.1, { sheet: '0|14 h.97|28 h.95|36|46 h.95|54|66 h.94|78 h1.02|88|100', pin: '0|8 h.9 w1.06|18 x-12 y-13 ~i|28 x-25 y9 h.88 w1.08|32 x-25 y9 ~o|38 x-19 y-4 ~i|46 x-13 y-1 h.88 w1.08|50 x-13 y-1 ~o|58 x-6 y-12 ~i|66 h.86 w1.1|74 y-3 ~i|82|100', a: '0 s.3|28 s.3|33 o1 s1.2|74 o1|86 s.6|100 s.3', b: '0 s.3|46 s.3|51 o1 s1.2|78 o1|90 s.6|100 s.3', blink: '0|20 x-1.4 h1.1|36 x-1.4 h1.1|50 x1.4 h1.1|64 x1.4|70 h.5|90 h.5|97|100' }, [
        A('sheet', 32, 60, B(P(poly('3,28,6 22.500,22,2 41.500,28,2 61,22,6 61,54,6 41.500,60.500,2 22.500,54,2 3,60.500,6'), k.mint), P('M22.500 0H41.500V64H22.500Z', '#86E4C9'), P('M41.500 0H64V64H41.500Z', '#2FC296'), L('M-2 42Q12 34 20 44T44 46T66 34', '#E2FBF3', 3.4))),
        H('a', 14, 53, E(15, 53, 3.4, 2, k.berryD)), H('b', 27, 43, E(27, 43.500, 3.4, 2, k.berryD)),
        A('pin', 40, 44, P('M40 45.500C38.500 45.500 37.500 44.500 36.500 43C31 35.500 24.500 29.500 24.500 20C24.500 10.500 31 4 40 4S55.500 10.500 55.500 20C55.500 29.500 49 35.500 43.500 43C42.500 44.500 41.500 45.500 40 45.500Z', k.coral), face(40, 20, { gap: 6.6, s: 1.05, bx: 3 }))]],

      // The envelope opens up to show there is nothing in it but a moth.
      blank: [2.1, { flap: '0|10 h1.06|22 h.05 ~s|23 h.05 o0|80 h.05 o0 ~s|81 h.05|92 h1.06|100', open: '0 h.05|22 h.05 ~s|23 h.05 o1 ~o|34 h1.06 o1|42 o1|70 o1 ~i|80 h.05 o1 ~s|81 h.05|100 h.05', moth: '0 y16 s.4|28 y16 s.4|34 y6 s.7 o1|44 x8 y-6 r14 o1|54 x-5 y-13 r-12 o1|64 x6 y-20 r12 o1|74 x-2 y-27 s.9|100 y16 s.4', wing: '0|100', box: '0|12 h.95 w1.02|24 h1.03|36|76|84 h.94 w1.03|92 h1.02|100', blink: '0|12 h.8|28 y-1.5 h1.2|44 x1.6 y-2 h1.15|54 x-1.4 y-2 h1.15|66 x1.4 y-2 h1.15|78 h.1|88 h.5|95 h.5|98|100' }, [
        H('open', 32, 24.500, P('M5 24.500C5 22 6.500 20 8.500 18.500L27 4.500Q32 1 37 4.500L55.500 18.500C57.500 20 59 22 59 24.500Z', '#FFC9A3')),
        A('box', 32, 60, P('M4.200 30C4.200 22.500 7.700 19.200 14 19.200H50C56.300 19.200 59.800 22.500 59.800 30V46H4.200Z', '#D9652B'),
          H('moth', 32, 26, T('translate(32 26)', A('wing', 0, 0, P('M-1 0C-4-8-13-8-12-1C-11.500 4-5 5-1 2ZM1 0C4-8 13-8 12-1C11.500 4 5 5 1 2Z', own('#B9A6E8'))), L('M0-3V4', k.plum, 3.4), L('M-1-5l-2-3M1-5l2-3', k.plum, 1.6))),
          P('M4 28.500Q4 25 7 26.800L26 38Q32 41.500 38 38L57 26.800Q60 25 60 28.500V50C60 57 56.500 60.500 50 60.500H14C7.500 60.500 4 57 4 50Z', k.orange), face(32, 48.5, { gap: 8.6, s: 1.05 })),
        A('flap', 32, 20, P('M4 29C4 22 7.500 19 14 19H50C56.500 19 60 22 60 29L38 40.500Q32 43.500 26 40.500Z', '#FFC08A'))]],

      // Somebody answers: dots, then a second bubble with a heart.
      review: [2, { talk: '0|10 h.96 w1.01|24 h1.03|36|60 r-3|72 r3|84|100', reply: '0 s.1|34 s.1 ~s|35 s.1 o1 ~o|48 s1.12 o1|56 o1|84 o1 ~i|93 s.1 o1 ~s|94 s.1|100 s.1', love: '0 s.2|52 s.2|62 s1.35 o1 ~o|72 s1 o1|80 s1.12 o1|86 s1 o1|92 s.2|100 s.2', dot: '0 y2 s.3|6 y2 s.3|12 o1 y-3|18 o1|28 o1 y-2|34 o1|38 s.3|100 y2 s.3', blink: '0|12 h1.1|34 x1.6 y-1.2 h1.15|52 x1.6 y-1.2 h1.15|62 h.5|88 h.5|96|100' }, [
        H('dot', 40, 8, C(38, 7, 2.6, k.pinkD)), H('dot@.08', 47, 7, C(46, 7, 2.6, k.pinkD)), H('dot@.16', 54, 7, C(54, 7, 2.6, k.pinkD)),
        A('talk', 18, 57, P(bubble, k.pink), face(31.500, 29.5, { gap: 9.5, s: 1.2, cheek: '#F0508F' })),
        H('reply', 56, 20, P('M45 -2H56C62 -2 66 2 66 8V10C66 16 62 20 57 20.500V23C57 25.300 55 26 53.300 24.500L49 20.500H45C39 20.500 35.500 16.500 35.500 10.500V8C35.500 2 39 -2 45 -2Z', own(k.blue)), H('love', 51, 10, hrt(51, 9.500, 0.95, '#FFFFFF')))]],

      // Three knobs wander off and come back to where they belong.
      defaults: [2, { a: '0|12 x-2|28 x20 ~o|56 x20 ~i|68 x-1|76|100', b: '0|18 x2|34 x-20 ~o|60 x-20 ~i|72 x1|80|100', body: '0|64 h.99|74 h.96 w1.01|84 h1.02|94|100', at: '32 60', glow: '0 s.6|70 s.6|78 o1 s1 ~o|88 o1 s1.12|96 s1.15|100 s.6', blink: '0|14 x-1.6 y1.6|32 x1.6 y1.8|50 x-1.6 y1.8|66 h.1|74 h.5|90 h.5|97|100' }, [
        H('glow', 32, 8, L('M14 3.500L12 0M32 1.500V-3M50 3.500L52 0', k.sunD, 3.4)),
        P('M17 6.500H47C56 6.500 60 10.500 60 19.500V47.500C60 56.500 56 60.500 47 60.500H17C8 60.500 4 56.500 4 47.500V19.500C4 10.500 8 6.500 17 6.500Z', k.sky), face(32, 21, { ...pinks, gap: 10, s: 1.2 }),
        L('M14.500 38.500H49.500M14.500 50.500H49.500', '#D8F0FF', 4.6), A('a', 23, 38.500, C(23, 38.500, 5.6, own(k.sun))), A('b', 41, 50.500, C(41, 50.500, 5.6, own(k.coral)))]],
    },
    simple: {},
  };
};
