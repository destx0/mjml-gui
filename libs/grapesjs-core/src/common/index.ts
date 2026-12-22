import * as State from '../state';
import { HTMLParserOptions } from '../parser/config/config';
export { default as $ } from '../utils/cash-dom';

interface NOOP {}

export const collectionEvents = 'add remove reset change';

export type Debounced = Function & { cancel(): void };

export type SetOptions = State.ModelSetOptions & {
  avoidStore?: boolean;
  avoidTransformers?: boolean;
  partial?: boolean;
};

export type AddOptions = State.AddOptions & { temporary?: boolean; action?: string };

export type DisableOptions = { fromMove?: boolean };

export type LocaleOptions = { locale?: boolean };

export type UndoOptions = { fromUndo?: boolean };

export type WithHTMLParserOptions = { parserOptions?: HTMLParserOptions };

export type RemoveOptions = State.Silenceable & UndoOptions & { dangerously?: boolean; temporary?: boolean };

export type EventHandler = State.EventHandler;

export type ObjectHash = State.ObjectHash;

export type ObjectAny = Record<string, any>;

export type ObjectStrings = Record<string, string>;

export type Nullable = undefined | null | false;

export interface OptionAsDocument {
  /**
   * Treat the HTML string as document (option valid on the root component, eg. will include doctype, html, head, etc.).
   */
  asDocument?: boolean;
}

// https://github.com/microsoft/TypeScript/issues/29729#issuecomment-1483854699
export type LiteralUnion<T, U> = T | (U & NOOP);

export type Position = {
  x: number;
  y: number;
};

export interface Coordinates {
  x: number;
  y: number;
}

export interface Dimensions {
  height: number;
  width: number;
}

export interface BoxRect extends Coordinates, Dimensions {}

export type ElementRect = {
  top: number;
  left: number;
  width: number;
  height: number;
};

export type CombinedModelConstructorOptions<
  E,
  M extends Model<any, any, E> = Model,
> = State.ModelConstructorOptions<M> & E;

export interface ViewOptions<TModel extends Model | undefined = Model, TElement extends Element = HTMLElement>
  extends State.ViewOptions<TModel, TElement> {}

/** mahMail: ours, not Backbone's (`state/`). */
export class Model<T extends ObjectHash = any, S = SetOptions, E = any> extends State.Model<T, S, E> {}

export class Collection<T extends Model = Model> extends State.Collection<T> {}

export class View<T extends Model | undefined = Model, E extends Element = HTMLElement> extends State.View<T, E> {}

export type PickMatching<T, V> = { [K in keyof T as T[K] extends V ? K : never]: T[K] };

export type ExtractMethods<T> = PickMatching<T, Function>;

export enum CoordinatesTypes {
  Screen = 'screen',
  World = 'world',
}

export const DEFAULT_COORDS: Coordinates = {
  x: 0,
  y: 0,
};

export const DEFAULT_BOXRECT: BoxRect = {
  ...DEFAULT_COORDS,
  width: 0,
  height: 0,
};

export type PrevToNewIdMap = Record<string, string>;

export type EventCallbackAdd<M> = [M, AddOptions];
export type EventCallbackUpdate<M> = [M, AddOptions];
export type EventCallbackRemove<M> = [M, RemoveOptions];
export type EventCallbackRemoveBefore<M> = [M, RemoveFn: () => void, RemoveOptions];
export type EventCallbackAll<E, M> = [{ event: E; model?: M; options: ObjectAny }];
