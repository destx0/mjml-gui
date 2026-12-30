/**
 * mahMail: the few functions the core took from underscore, with the same
 * behaviour. Imports nothing, so everything may import it.
 */
type AnyObject = Record<string, any> & object;

export const isArray = Array.isArray;
export const isString = (value: any): value is string => typeof value === 'string';
export const isNumber = (value: any): value is number => typeof value === 'number';
export const isBoolean = (value: any): value is boolean => typeof value === 'boolean';
export const isUndefined = (value: any): value is undefined => value === undefined;
export const isFunction = (value: any): value is Function => typeof value === 'function';
/** Lists and functions are objects too. */
export const isObject = (value: any): value is AnyObject => !!value && (typeof value === 'object' || typeof value === 'function');
export const isElement = (value: any): value is Element => !!value && value.nodeType === 1;

export const has = (obj: any, key: string): boolean => obj != null && Object.hasOwn(obj, key);
/** Its own keys; none for what isn't an object. */
export const keys = (obj: any): string[] => (isObject(obj) ? Object.keys(obj) : []);

/** Nothing in it: no items, letters or keys. */
export const isEmpty = (value: any): boolean =>
  value == null || (isArray(value) || isString(value) ? !value.length : !keys(value).length);

/** Each item of a list (of the DOM's too), or each value and key of an object. Fine with nothing. */
export function each<T>(list: ArrayLike<T> | null | undefined, fn: (item: T, index: number, list: any) => void): void;
export function each<T extends object>(obj: T | null | undefined, fn: (value: T[keyof T], key: Extract<keyof T, string>, obj: T) => void): void;
export function each(obj: any, fn: (value: any, key: any, obj: any) => void): void {
  if (obj == null) return;
  if (typeof obj.length === 'number' && obj.length >= 0) for (let i = 0; i < obj.length; i++) fn(obj[i], i, obj);
  else for (const key of keys(obj)) fn(obj[key], key, obj);
}

/** `obj[key]`, or what it returns when it is a method. */
export function result(obj: any, key: string): any {
  const value = obj?.[key];
  return isFunction(value) ? value.call(obj) : value;
}

/** Its methods keep their `this` when passed on. */
export function bindAll(obj: any, ...names: string[]): void {
  for (const name of names) obj[name] = obj[name].bind(obj);
}

let lastId = 0;
export const uniqueId = (prefix = ''): string => `${prefix}${++lastId}`;

export interface Debounced<A extends any[]> {
  (...args: A): void;
  cancel(): void;
}

/** Runs once, `wait` ms after the last call, with that call's arguments. One timer, however many calls. */
export function debounce<A extends any[]>(fn: (...args: A) => any, wait: number): Debounced<A> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let called = 0;
  let args: A | undefined;
  let self: any;
  const later = () => {
    const left = wait - (Date.now() - called);
    if (left > 0) {
      timer = setTimeout(later, left);
      return;
    }
    const [on, given] = [self, args!];
    timer = args = self = undefined;
    fn.apply(on, given);
  };
  const debounced = function (this: any, ...given: A) {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    self = this;
    args = given;
    called = Date.now();
    timer ??= setTimeout(later, wait);
  } as Debounced<A>;
  debounced.cancel = () => {
    clearTimeout(timer);
    timer = args = self = undefined;
  };
  return debounced;
}

/** Same content, however deep. Functions, and objects of different classes, are only equal to themselves. */
export function isEqual(a: any, b: any): boolean {
  return equal(a, b, []);
}

function equal(a: any, b: any, open: Array<[any, any]>): boolean {
  if (a === b) return a !== 0 || 1 / a === 1 / b;
  if (a == null || b == null) return false;
  if (typeof a !== 'object' || typeof b !== 'object') return a !== a && b !== b;
  const kind = Object.prototype.toString.call(a);
  if (kind !== Object.prototype.toString.call(b)) return false;
  if (kind === '[object Date]') return Object.is(+a, +b);
  if (kind === '[object RegExp]') return String(a) === String(b);
  const list = isArray(a);
  if (!list) {
    // Without a prototype, or from another frame: as good as a plain one.
    const [A, B] = [a.constructor, b.constructor];
    if (A !== B && 'constructor' in a && 'constructor' in b && isFunction(A) && isFunction(B) && !(A instanceof A && B instanceof B)) return false;
  }
  // Inside itself: equal when the other one is so at the same place.
  const seen = open.find(([x]) => x === a);
  if (seen) return seen[1] === b;
  open.push([a, b]);
  let same: boolean;
  if (list) same = a.length === b.length && a.every((item: any, i: number) => equal(item, b[i], open));
  else if (kind === '[object Map]' || kind === '[object Set]') same = equal([...a], [...b], open);
  else {
    const own = Object.keys(a);
    same = own.length === Object.keys(b).length && own.every((key) => has(b, key) && equal(a[key], b[key], open));
  }
  open.pop();
  return same;
}
