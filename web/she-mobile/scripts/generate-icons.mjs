import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const here = dirname(fileURLToPath(import.meta.url));
const outputDir = resolve(here, "../public/icons");

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return c >>> 0;
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typed = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typed));
  return Buffer.concat([length, typed, crc]);
}

function encodePng(size, pixels) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y += 1) {
    raw[y * (size * 4 + 1)] = 0;
    pixels.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0))
  ]);
}

const NAVY = [15, 23, 42];
const HELMET = [245, 179, 1];
const HELMET_DARK = [217, 154, 0];
const GREEN = [34, 197, 94];

function roundedRectInside(x, y, size, radius) {
  const cx = Math.min(Math.max(x, radius), size - radius);
  const cy = Math.min(Math.max(y, radius), size - radius);
  return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
}

function shade(u, v, maskable) {
  const scale = maskable ? 0.72 : 0.9;
  const px = (u - 0.5) / scale + 0.5;
  const py = (v - 0.5) / scale + 0.5;
  const domeCx = 0.5;
  const domeCy = 0.64;
  const domeR = 0.3;
  if ((px - 0.86) ** 2 + (py - 0.26) ** 2 <= 0.12 ** 2) {
    const checkA = Math.abs((py - 0.27) - (px - 0.8) * 1) < 0.022 && px > 0.79 && px < 0.84;
    const checkB = Math.abs((py - 0.31) + (px - 0.84) * 1.4) < 0.024 && px > 0.835 && px < 0.92;
    return checkA || checkB ? NAVY : GREEN;
  }
  if (py >= 0.64 && py <= 0.72 && px >= 0.14 && px <= 0.86) {
    return HELMET;
  }
  if (py <= domeCy && (px - domeCx) ** 2 + (py - domeCy) ** 2 <= domeR ** 2) {
    if (Math.abs(px - domeCx) < 0.045 && py < domeCy - 0.06) {
      return HELMET_DARK;
    }
    return HELMET;
  }
  return null;
}

function render(size, maskable) {
  const pixels = Buffer.alloc(size * size * 4);
  const samples = 3;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const fx = x + (sx + 0.5) / samples;
          const fy = y + (sy + 0.5) / samples;
          const inside = maskable || roundedRectInside(fx, fy, size, size * 0.2);
          if (!inside) {
            continue;
          }
          const color = shade(fx / size, fy / size, maskable) ?? NAVY;
          r += color[0];
          g += color[1];
          b += color[2];
          a += 255;
        }
      }
      const count = samples * samples;
      const offset = (y * size + x) * 4;
      const coverage = a / 255;
      pixels[offset] = coverage ? Math.round(r / coverage) : 0;
      pixels[offset + 1] = coverage ? Math.round(g / coverage) : 0;
      pixels[offset + 2] = coverage ? Math.round(b / coverage) : 0;
      pixels[offset + 3] = Math.round(a / count);
    }
  }
  return encodePng(size, pixels);
}

await mkdir(outputDir, { recursive: true });
const targets = [
  ["icon-192.png", 192, false],
  ["icon-512.png", 512, false],
  ["icon-maskable-512.png", 512, true]
];
for (const [name, size, maskable] of targets) {
  const png = render(size, maskable);
  await writeFile(resolve(outputDir, name), png);
  console.log(`${name}: ${png.length} bytes`);
}
