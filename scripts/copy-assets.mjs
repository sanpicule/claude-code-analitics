import { chmod, mkdir } from "node:fs/promises";

await mkdir("dist/ui", { recursive: true });
await chmod("dist/src/cli/index.js", 0o755);
