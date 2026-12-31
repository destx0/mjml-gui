/** Stylesheets for their side effect (Vite injects them). */
declare module '*.css';

/** A drawing as its markup. */
declare module '*.svg?raw' {
  const markup: string;
  export default markup;
}

declare module '*.svelte' {
  import type { Component } from 'svelte';
  const component: Component<any, any>;
  export default component;
}
