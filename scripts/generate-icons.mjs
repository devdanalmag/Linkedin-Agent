// Pure Node.js PNG generator (zero native dependencies) creating crisp 16x16, 48x48, and 128x128 icons.
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { resolve } from 'node:path';

const SIZES = [16, 48, 128];
const OUT_DIR = resolve(process.cwd(), 'public/icons');

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // no filter
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const compressed = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function drawIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const radius = size * 0.22;
  const pad = Math.max(0.5, size * 0.04);

  function inRoundedRect(x, y, x0, y0, x1, y1, r) {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false;
    const cx = Math.max(x0 + r, Math.min(x1 - r, x));
    const cy = Math.max(y0 + r, Math.min(y1 - r, y));
    const dx = x - cx;
    const dy = y - cy;
    return dx * dx + dy * dy <= r * r;
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const idx = (y * size + x) * 4;

      if (!inRoundedRect(px, py, pad, pad, size - pad, size - pad, radius)) {
        continue;
      }

      // LinkedIn-inspired deep blue gradient (#0A66C2 -> #004182)
      const t = (x + y) / (2 * size);
      let r = Math.round(10 * (1 - t) + 0 * t);
      let g = Math.round(102 * (1 - t) + 65 * t);
      let b = Math.round(194 * (1 - t) + 130 * t);
      let a = 255;

      // Normalized coordinates [0..1]
      const nx = px / size;
      const ny = py / size;

      // Crisp white "L" + AI spark dot motif
      const isLStem = nx >= 0.25 && nx <= 0.39 && ny >= 0.24 && ny <= 0.76;
      const isLBase = nx >= 0.25 && nx <= 0.62 && ny >= 0.63 && ny <= 0.76;

      // Sparkle star in upper right (4-point diamond)
      const sx = (nx - 0.69) / 0.16;
      const sy = (ny - 0.34) / 0.16;
      const isSpark = Math.abs(sx) + Math.abs(sy) <= 1.0 && (Math.abs(sx) <= 0.45 || Math.abs(sy) <= 0.45);

      if (isLStem || isLBase) {
        r = 255;
        g = 255;
        b = 255;
      } else if (isSpark) {
        // Warm bright cyan-white AI accent
        r = 125;
        g = 249;
        b = 255;
      }

      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = a;
    }
  }

  return encodePng(size, size, rgba);
}

mkdirSync(OUT_DIR, { recursive: true });
for (const size of SIZES) {
  const png = drawIcon(size);
  writeFileSync(resolve(OUT_DIR, `icon-${size}.png`), png);
  console.log(`Generated public/icons/icon-${size}.png (${size}x${size})`);
}
