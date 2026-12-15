/** A file the bundler copies next to the page and names by its hash, never inlined into the code. */
declare module "*.webp?no-inline" {
  const url: string;
  export default url;
}
