declare module "node:fs" {
  export function readFileSync(path: string, encoding: "utf8"): string;
  export function readdirSync(path: string): string[];
}

declare module "node:path" {
  const path: {
    resolve(...paths: string[]): string;
    join(...paths: string[]): string;
  };
  export default path;
}

interface ImportMeta {
  readonly dirname: string;
}
