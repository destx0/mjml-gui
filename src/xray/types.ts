/** What the X-ray knows of a drawn email. All lengths are email pixels (before a phone shrinks the email to fit). */

export interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}

/** Top left, top right, bottom right, bottom left. */
export type Corners = [number, number, number, number];

export type Kind = 'text' | 'button' | 'image' | 'box' | 'line';

/** A colour and the tag that sets it. */
export interface Paint {
  /** `#RRGGBB`, `#RRGGBB 50%`, or 'none'. */
  color: string;
  /** A picture or gradient is painted over it. */
  image?: boolean;
  from?: Element;
}

/** A stretch of text of one style. */
export interface Run {
  text: string;
  size: number;
  line: number | null;
  weight: number;
  italic: boolean;
  family: string;
  /** As seen: see-through text is mixed with what is behind it. */
  color: string;
  /** The colour behind it; null over a picture. */
  on: string | null;
  /** `underline`, `line-through`… or ''. */
  decoration: string;
  /** `uppercase`… or ''. */
  transform: string;
  /** Letter spacing. */
  spacing: number;
  href?: string;
}

export interface Item {
  /** Its number, the same in every client; 0 until given. */
  n: number;
  /** The same thing in another client. */
  key: string;
  kind: Kind;
  name: string;
  el: Element;
  /** The line of its tag in the code. */
  line: number | null;
  box: Box;
  /** The space a line of text has above and below its letters. */
  leading: { t: number; b: number };
  /** The width kept for it: a short heading has its whole line, a button in the middle the room beside it too. */
  lane?: { l: number; r: number };
  /** Behind a text; a button's, box's or line's own. */
  fill: Paint;
  /** As drawn. */
  corners: Corners;
  /** As set, when they don't show, and why. */
  hiddenCorners?: { set: Corners; why: string };
  padding: [number, number, number, number];
  /** `1 solid #DDDDDD`, per side when they differ, '' without one. */
  border: string;
  borderWidths: [number, number, number, number];
  borderColor: string;
  shadow: boolean;
  runs: Run[];
  lines: Box[];
  align: string;
  alt?: string | null;
  href?: string;
  /** An image's address as the code has it. */
  src?: string;
  /** What its file holds, when that is known. */
  file?: string;
  /** The smallest box it sits in. */
  parent: Item | null;
}

/** One client's (or width's) drawing of an email. */
export interface View {
  client: string;
  label: string;
  width: number;
  height: number;
  /** On-screen px per email px: under 1 where a phone shrinks the email. */
  scale: number;
  page: Paint;
  items: Item[];
  doc: Document;
  frame: HTMLIFrameElement;
  /** Dark mode was asked for, and how this inbox does it isn't known. */
  light?: boolean;
  /** Clipped, missing images, removed styles… */
  notes: string[];
  /** Gmail: the email's bytes, and where it is cut (null: whole). */
  clip?: { size: number; cut: number | null };
}

export type PartKind = 'margin' | 'padding' | 'border' | 'spacer' | 'space' | 'item' | 'unknown';

/** A piece of a gap, from the first thing to the second. */
export interface Part {
  kind: PartKind;
  px: number;
  from: number;
  to: number;
  /** `8 padding-bottom of <td> line 31`, without the number. */
  what: string;
}

export interface Gap {
  px: number;
  axis: 'y' | 'x';
  /** Email coordinates along the axis. */
  from: number;
  to: number;
  parts: Part[];
}

export interface Section {
  id: string;
  name: string;
  /** The numbers of its items. */
  items: number[];
}
