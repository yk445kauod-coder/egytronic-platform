// Pages uploads _worker.js verbatim, so the module graph under worker/ is folded
// into one file here. Edit the modules; this script owns dist/_worker.js.
import { build } from "esbuild";

await build({
  entryPoints: ["worker/index.js"],
  outfile: "dist/_worker.js",
  bundle: true,
  format: "esm",
  target: "es2022",
  legalComments: "none",
  banner: {
    js: "// Built from worker/ by scripts/build-worker.mjs. Do not edit this copy.",
  },
});

console.log("worker: dist/_worker.js");
