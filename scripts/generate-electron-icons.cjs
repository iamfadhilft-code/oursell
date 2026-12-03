/**
 * Pure Node.js generator for electron/assets/icon.png (512x512) and
 * electron/assets/icon.ico (16, 32, 48, 64, 128, 256) matching public/icons/icon-512.svg.
 *
 * Usage: node scripts/generate-electron-icons.cjs
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'electron', 'assets');

// CRC32 table for PNG chunks
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.writeUInt8(8, 8); // bit depth
  ihdr.writeUInt8(6, 9); // RGBA
  ihdr.writeUInt8(0, 10);
  ihdr.writeUInt8(0, 11);
  ihdr.writeUInt8(0, 12);

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter None
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// Signed distance to rounded box centered at (cx, cy) with half-size (hx, hy) and radius r
function sdRoundedBox(px, py, cx, cy, hx, hy, r) {
  const qx = Math.abs(px - cx) - hx + r;
  const qy = Math.abs(py - cy) - hy + r;
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
}

// Signed distance to bold geometric "O" ring
function sdLetterO(px, py, cx, cy) {
  // Elliptical outer & inner for crisp modern "O"
  const dx = (px - cx) / 0.175;
  const dy = (py - cy) / 0.21;
  const distOuter = (Math.hypot(dx, dy) - 1) * 0.175;
  const idx = (px - cx) / 0.095;
  const idy = (py - cy) / 0.132;
  const distInner = (Math.hypot(idx, idy) - 1) * 0.095;
  return Math.max(distOuter, -distInner);
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function samplePixel(nx, ny, pixelScale) {
  // Outer dark rounded square: [0..1], radius 116/512
  const dOuter = sdRoundedBox(nx, ny, 0.5, 0.5, 0.5, 0.5, 116 / 512);
  const aa = 1.25 / pixelScale;
  const outerAlpha = Math.max(0, Math.min(1, 0.5 - dOuter / aa));
  if (outerAlpha <= 0) {
    return [0, 0, 0, 0];
  }

  // Base background #080B0B
  let r = 8;
  let g = 11;
  let b = 11;

  // Inner emerald rounded square: [64..448]/512 -> half-size 192/512, radius 90/512
  const dInner = sdRoundedBox(nx, ny, 0.5, 0.5, 192 / 512, 192 / 512, 90 / 512);
  const innerMask = Math.max(0, Math.min(1, 0.5 - dInner / aa));

  if (innerMask > 0) {
    // Gradient from bottom-left (#059669) to top-right (#10B981)
    const gradT = Math.max(0, Math.min(1, (nx + (1 - ny)) * 0.5));
    const gr = lerp(5, 16, gradT);
    const gg = lerp(150, 185, gradT);
    const gb = lerp(105, 129, gradT);

    // Letter "O" cut out in #080B0B
    const dO = sdLetterO(nx, ny, 0.5, 0.5);
    const oMask = Math.max(0, Math.min(1, 0.5 - dO / aa));

    const ir = lerp(gr, 8, oMask);
    const ig = lerp(gg, 11, oMask);
    const ib = lerp(gb, 11, oMask);

    r = lerp(r, ir, innerMask);
    g = lerp(g, ig, innerMask);
    b = lerp(b, ib, innerMask);
  }

  return [clampByte(r), clampByte(g), clampByte(b), clampByte(outerAlpha * 255)];
}

function renderIconPng(size) {
  const rgba = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5) / size;
      const ny = (y + 0.5) / size;
      const [r, g, b, a] = samplePixel(nx, ny, size);
      const idx = (y * size + x) * 4;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = a;
    }
  }
  return encodePng(size, size, rgba);
}

function buildIcoFromPngs(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);

  const dirSize = 16 * entries.length;
  let offset = 6 + dirSize;
  const dirBuffers = [];
  const dataBuffers = [];

  for (const { size, buffer } of entries) {
    const dir = Buffer.alloc(16);
    dir.writeUInt8(size >= 256 ? 0 : size, 0);
    dir.writeUInt8(size >= 256 ? 0 : size, 1);
    dir.writeUInt8(0, 2);
    dir.writeUInt8(0, 3);
    dir.writeUInt16LE(1, 4);
    dir.writeUInt16LE(32, 6);
    dir.writeUInt32LE(buffer.length, 8);
    dir.writeUInt32LE(offset, 12);
    dirBuffers.push(dir);
    dataBuffers.push(buffer);
    offset += buffer.length;
  }

  return Buffer.concat([header, ...dirBuffers, ...dataBuffers]);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const png512 = renderIconPng(512);
fs.writeFileSync(path.join(OUT_DIR, 'icon.png'), png512);

const icoSizes = [16, 32, 48, 64, 128, 256];
const entries = icoSizes.map((size) => ({
  size,
  buffer: renderIconPng(size),
}));
const icoBuffer = buildIcoFromPngs(entries);
fs.writeFileSync(path.join(OUT_DIR, 'icon.ico'), icoBuffer);

console.log('Generated icon.png (512x512) and icon.ico (16..256) in', OUT_DIR);
