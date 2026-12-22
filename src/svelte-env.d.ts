/** Stylesheets for their side effect (Vite injects them). */
declare module '*.css';

declare module '*.svelte' {
  import type { Component } from 'svelte';
  const component: Component<any, any>;
  export default component;
}
