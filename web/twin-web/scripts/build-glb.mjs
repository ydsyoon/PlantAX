import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { buildPlant, countDrawCalls } from "../src/scene/plantGeometry.ts";

class NodeFileReader {
  result = null;
  onloadend = null;

  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buffer) => {
      this.result = buffer;
      this.onloadend?.();
    });
  }
}

globalThis.FileReader ??= NodeFileReader;

const here = dirname(fileURLToPath(import.meta.url));
const output = resolve(here, "../public/models/cdu.glb");
const plant = buildPlant();

const glb = await new GLTFExporter().parseAsync(plant, {
  binary: true,
  onlyVisible: true,
  includeCustomExtensions: false
});

await mkdir(dirname(output), { recursive: true });
await writeFile(output, Buffer.from(glb));

const sizeKb = (glb.byteLength / 1024).toFixed(1);
console.log(`cdu.glb written: ${output} (${sizeKb} KiB, ${countDrawCalls(plant)} meshes)`);
