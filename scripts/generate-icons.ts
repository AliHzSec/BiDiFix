import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SIZES = [16, 32, 48, 128];

// --- Minimal PNG encoder (RGBA, 8-bit, no dependencies) ----------------------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeAndData = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData), 0);
  return Buffer.concat([length, typeAndData, crc]);
}

function encodePng(width: number, height: number, rgba: Buffer): Buffer {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  // bytes 10..12 (compression/filter/interlace) stay 0

  // One filter byte (0 = none) per scanline, then the row's RGBA bytes.
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }

  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// --- Icon artwork ------------------------------------------------------------
function lerp(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

/** Coverage (0..1) of a pixel inside a rounded rectangle, for cheap AA edges. */
function roundedRectCoverage(x: number, y: number, size: number, radius: number): number {
  const cx = Math.min(Math.max(x, radius), size - radius);
  const cy = Math.min(Math.max(y, radius), size - radius);
  const dx = x - cx;
  const dy = y - cy;
  const dist = Math.hypot(dx, dy);
  return Math.max(0, Math.min(1, radius + 0.5 - dist));
}

function inRect(x: number, y: number, left: number, top: number, w: number, h: number): boolean {
  return x >= left && x < left + w && y >= top && y < top + h;
}

function drawIcon(size: number): Buffer {
  const rgba = Buffer.alloc(size * size * 4);
  const radius = size * 0.22;

  // Three "text lines": right-aligned (RTL), left-aligned (LTR), right-aligned
  // — a compact glyph for mixed bidirectional text.
  const pad = size * 0.24;
  const content = size - pad * 2;
  const lineH = Math.max(1, Math.round(size * 0.09));
  const gap = Math.max(1, Math.round(size * 0.1));
  const top = Math.round(size * 0.3);
  const lines = [
    { y: top, left: pad + content * 0.25, w: content * 0.75 }, // RTL
    { y: top + lineH + gap, left: pad, w: content * 0.55 }, // LTR
    { y: top + (lineH + gap) * 2, left: pad + content * 0.1, w: content * 0.9 }, // RTL
  ];

  for (let y = 0; y < size; y += 1) {
    const t = y / (size - 1);
    const bg = [lerp(91, 58, t), lerp(140, 91, t), lerp(255, 176, t)];
    for (let x = 0; x < size; x += 1) {
      const coverage = roundedRectCoverage(x + 0.5, y + 0.5, size, radius);
      if (coverage <= 0) continue;

      let r = bg[0]!;
      let g = bg[1]!;
      let b = bg[2]!;
      for (const line of lines) {
        if (inRect(x, y, line.left, line.y, line.w, lineH)) {
          r = 245;
          g = 247;
          b = 255;
          break;
        }
      }
      const i = (y * size + x) * 4;
      rgba[i] = r;
      rgba[i + 1] = g;
      rgba[i + 2] = b;
      rgba[i + 3] = Math.round(coverage * 255);
    }
  }
  return encodePng(size, size, rgba);
}

async function run(): Promise<void> {
  const outDir = resolve(ROOT, "icons");
  await mkdir(outDir, { recursive: true });
  for (const size of SIZES) {
    const file = resolve(outDir, `icon-${size}.png`);
    await writeFile(file, drawIcon(size));
    console.log(`[BiDiFix] wrote ${file}`);
  }
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
