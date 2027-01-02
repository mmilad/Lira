// Minimal Deno surface used by the already-converted SDK conformance consumers.
declare namespace Deno {
  const args: string[];
  const version: { readonly deno: string };
  namespace errors {
    class NotCapable extends Error {}
  }
  const permissions: {
    query(desc: { name: string; path?: string; variable?: string }): Promise<{ state: string }>;
  };
  const env: {
    get(name: string): string | undefined;
  };
  function readTextFile(path: string): Promise<string>;
}
