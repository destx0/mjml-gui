/** Motions several icons share: what points somewhere goes there, what is a line grows. */
const f = (v: number) => Math.round(v * 100) / 100;

/** A step that way, and back. */
export const nudge = (x: number, y: number) => `0|18 x${f(-x / 2)} y${f(-y / 2)}|50 x${x} y${y} ~o|74 x${f(-x / 5)} y${f(-y / 5)}|100`;
/** Out one way, in from the other side. */
export const through = (x: number, y: number) => `0|10 x${f(-x / 8)} y${f(-y / 8)} ~i|38 x${x} y${y} o0 ~s|40 x${-x} y${-y} o0|44 x${f(-x * 0.8)} y${f(-y * 0.8)} o1 ~o|78 x${f(x / 10)} y${f(y / 10)}|100`;
export const pop = '0|20 s.76|50 s1.2 ~o|74 s.95|100';
export const hop = (y: number) => `0|16 y2 h.9 w1.06|44 y${-y} ~i|64 y1 h.9 w1.06|80 y${f(-y / 6)}|100`;
/** From its start to its end; the line is a `DL`. */
export const draw = '0|8 ~s|9 o0 d100 ~s|14 d100|64 ~o|100';
export const growX = '0|20 w.3 ~o|62 w1.08|80 w.97|100';
export const growY = '0|20 h.3 ~o|62 h1.08|80 h.97|100';
export const march = '0 ~l|100 d-32';
export const wobble = '0|14 r-13|34 r12|54 r-8|74 r4|100';
/** Something small that is only there while it plays. */
export const flash = '0 s.2|34 s.2|56 s1.2 o1 ~o|72 s1 o1|90 s.6|100 s.2';
export const turn = (deg: number) => `0|14 r${f(-deg / 12)} ~i|60 r${f(deg * 1.05)} ~o|78 r${f(deg * 0.98)}|99 r${deg} ~s|100`;
