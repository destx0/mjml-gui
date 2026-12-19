/** chobitsu's browser build, served as a file (the inspected frame loads it; the CSP names its URL). */
declare module 'chobitsu?url' {
  const url: string;
  export default url;
}
