/** Vite `?worker` imports (Monaco's language workers, bundled). */
declare module '*?worker' {
  const WorkerFactory: new () => Worker;
  export default WorkerFactory;
}
