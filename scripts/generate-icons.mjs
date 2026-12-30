/**
 * Generates PWA and Android launcher/splash icons from `src/assets/logo.png` without extra dependencies.
 * Run after replacing the logo: `node scripts/generate-icons.mjs` (then `yarn cap sync android`).
 */
import { deflateSync, inflateSync } from 'node:zlib';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const sourcePath = join(root, 'src/assets/logo.png');

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])), 0);
  return Buffer.concat([length, typeBytes, data, crc]);
}

function decodePng(bytes) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (!bytes.subarray(0, 8).equals(signature)) throw new Error('Source is not a PNG file.');
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idat = [];
  while (offset < bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }
  if (bitDepth !== 8 || interlace !== 0 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(
      `Unsupported PNG format (bitDepth=${bitDepth}, colorType=${colorType}, interlace=${interlace}). ` +
        'Use an 8-bit non-interlaced RGB or RGBA logo.png.',
    );
  }
  const channels = colorType === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(idat));
  const out = new Uint8Array(width * height * 4);
  const prev = new Uint8Array(stride);
  const cur = new Uint8Array(stride);
  let pos = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[pos];
    pos += 1;
    for (let i = 0; i < stride; i += 1) {
      const value = raw[pos + i];
      const left = i >= channels ? cur[i - channels] : 0;
      const above = prev[i];
      const upperLeft = i >= channels ? prev[i - channels] : 0;
      let reconstructed = value;
      if (filter === 1) reconstructed += left;
      else if (filter === 2) reconstructed += above;
      else if (filter === 3) reconstructed += Math.floor((left + above) / 2);
      else if (filter === 4) {
        const p = left + above - upperLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - above);
        const pc = Math.abs(p - upperLeft);
        reconstructed += pa <= pb && pa <= pc ? left : pb <= pc ? above : upperLeft;
      } else if (filter !== 0) {
        throw new Error(`Unknown PNG filter: ${filter}`);
      }
      cur[i] = reconstructed & 0xff;
    }
    for (let x = 0; x < width; x += 1) {
      const src = x * channels;
      const dst = (y * width + x) * 4;
      out[dst] = cur[src];
      out[dst + 1] = cur[src + 1];
      out[dst + 2] = cur[src + 2];
      out[dst + 3] = channels === 4 ? cur[src + 3] : 255;
    }
    prev.set(cur);
    pos += stride;
  }
  return { width, height, rgba: out };
}

function encodePng(width, height, rgba) {
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter: none
    Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, rowStart + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Area-averaged resize (box filter) preserves detail when downscaling a large logo. */
function resizeRgba(src, dstW, dstH) {
  const out = new Uint8Array(dstW * dstH * 4);
  for (let y = 0; y < dstH; y += 1) {
    const sy0 = (y * src.height) / dstH;
    const sy1 = ((y + 1) * src.height) / dstH;
    const yStart = Math.floor(sy0);
    const yEnd = Math.min(src.height, Math.ceil(sy1));
    for (let x = 0; x < dstW; x += 1) {
      const sx0 = (x * src.width) / dstW;
      const sx1 = ((x + 1) * src.width) / dstW;
      const xStart = Math.floor(sx0);
      const xEnd = Math.min(src.width, Math.ceil(sx1));
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let count = 0;
      for (let sy = yStart; sy < yEnd; sy += 1) {
        for (let sx = xStart; sx < xEnd; sx += 1) {
          const idx = (sy * src.width + sx) * 4;
          const alpha = src.rgba[idx + 3] / 255;
          r += src.rgba[idx] * alpha;
          g += src.rgba[idx + 1] * alpha;
          b += src.rgba[idx + 2] * alpha;
          a += src.rgba[idx + 3];
          count += 1;
        }
      }
      const dst = (y * dstW + x) * 4;
      const totalAlpha = a / count;
      if (totalAlpha > 0) {
        out[dst] = Math.round(r / (a / 255));
        out[dst + 1] = Math.round(g / (a / 255));
        out[dst + 2] = Math.round(b / (a / 255));
      }
      out[dst + 3] = Math.round(totalAlpha);
    }
  }
  return { width: dstW, height: dstH, rgba: out };
}

function blankCanvas(width, height, color = [255, 255, 255, 255]) {
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = color[0];
    rgba[i + 1] = color[1];
    rgba[i + 2] = color[2];
    rgba[i + 3] = color[3];
  }
  return { width, height, rgba };
}

function drawScaled(dst, src, x, y, size) {
  const scaled = resizeRgba(src, size, size);
  for (let sy = 0; sy < scaled.height; sy += 1) {
    const dy = y + sy;
    if (dy < 0 || dy >= dst.height) continue;
    for (let sx = 0; sx < scaled.width; sx += 1) {
      const dx = x + sx;
      if (dx < 0 || dx >= dst.width) continue;
      const sIdx = (sy * scaled.width + sx) * 4;
      const dIdx = (dy * dst.width + dx) * 4;
      const sa = scaled.rgba[sIdx + 3] / 255;
      if (sa === 0) continue;
      const da = dst.rgba[dIdx + 3] / 255;
      const outA = sa + da * (1 - sa);
      for (let c = 0; c < 3; c += 1) {
        dst.rgba[dIdx + c] = Math.round(
          (scaled.rgba[sIdx + c] * sa + dst.rgba[dIdx + c] * da * (1 - sa)) / outA,
        );
      }
      dst.rgba[dIdx + 3] = Math.round(outA * 255);
    }
  }
}

function applyCircularMask(canvas, supersample = 4) {
  const { width, height, rgba } = canvas;
  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.min(width, height) / 2;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let covered = 0;
      for (let sy = 0; sy < supersample; sy += 1) {
        for (let sx = 0; sx < supersample; sx += 1) {
          const px = x + (sx + 0.5) / supersample;
          const py = y + (sy + 0.5) / supersample;
          if ((px - cx) ** 2 + (py - cy) ** 2 <= radius ** 2) covered += 1;
        }
      }
      rgba[(y * width + x) * 4 + 3] = Math.round(
        (rgba[(y * width + x) * 4 + 3] * covered) / (supersample * supersample),
      );
    }
  }
}

function writePng(relativePath, canvas) {
  const fullPath = join(root, relativePath);
  mkdirSync(join(fullPath, '..'), { recursive: true });
  writeFileSync(fullPath, encodePng(canvas.width, canvas.height, canvas.rgba));
}

function svgWithEmbeddedPng(pngBytes, size) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><image width="${size}" height="${size}" href="data:image/png;base64,${pngBytes.toString('base64')}"/></svg>\n`;
}

if (!existsSync(sourcePath)) {
  throw new Error('src/assets/logo.png not found.');
}
const logo = decodePng(readFileSync(sourcePath));

// PWA icons and browser favicons.
for (const [size, file] of [
  [64, 'public/favicon.png'],
  [180, 'public/icons/icon-180.png'],
  [192, 'public/icons/icon-192.png'],
  [512, 'public/icons/icon-512.png'],
]) {
  writePng(file, resizeRgba(logo, size, size));
}
writeFileSync(join(root, 'public/favicon.svg'), svgWithEmbeddedPng(readFileSync(join(root, 'public/favicon.png')), 64));
writeFileSync(
  join(root, 'public/icons/icon.svg'),
  svgWithEmbeddedPng(readFileSync(join(root, 'public/icons/icon-192.png')), 192),
);
// Web "maskable" icon: logo inside the 80% safe zone on a black background.
const maskable = blankCanvas(512, 512, [0, 0, 0, 255]);
drawScaled(maskable, logo, 52, 52, 408);
writePng('public/icons/icon-maskable-512.png', maskable);

// Android legacy launcher icons + adaptive foreground.
const densities = [
  ['mdpi', 48],
  ['hdpi', 72],
  ['xhdpi', 96],
  ['xxhdpi', 144],
  ['xxxhdpi', 192],
];
for (const [density, size] of densities) {
  const dir = `android/app/src/main/res/mipmap-${density}`;
  // Legacy square icon: full logo (its own black background fills the tile).
  writePng(`${dir}/ic_launcher.png`, resizeRgba(logo, size, size));

  // Legacy round icon: black circle with the logo kept inside the safe area.
  const round = blankCanvas(size, size, [0, 0, 0, 255]);
  const roundLogoSize = Math.round(size * 0.72);
  drawScaled(round, logo, Math.round((size - roundLogoSize) / 2), Math.round((size - roundLogoSize) / 2), roundLogoSize);
  applyCircularMask(round);
  writePng(`${dir}/ic_launcher_round.png`, round);

  // Adaptive foreground: 108dp canvas, artwork inside the 66dp safe zone, transparent outside.
  const foregroundSize = Math.round((size / 48) * 108);
  const foreground = blankCanvas(foregroundSize, foregroundSize, [0, 0, 0, 0]);
  const safeSize = Math.round(foregroundSize * (66 / 108));
  drawScaled(
    foreground,
    logo,
    Math.round((foregroundSize - safeSize) / 2),
    Math.round((foregroundSize - safeSize) / 2),
    safeSize,
  );
  writePng(`${dir}/ic_launcher_foreground.png`, foreground);
}

// Splash screens: black background with a centered logo.
const resRoot = join(root, 'android/app/src/main/res');
for (const splashDir of readdirSync(resRoot).filter((name) => name.startsWith('drawable') && existsSync(join(resRoot, name, 'splash.png')))) {
  const existing = decodePng(readFileSync(join(resRoot, splashDir, 'splash.png')));
  const canvas = blankCanvas(existing.width, existing.height, [0, 0, 0, 255]);
  const tile = Math.round(Math.min(existing.width, existing.height) * 0.54);
  drawScaled(canvas, logo, Math.round((existing.width - tile) / 2), Math.round((existing.height - tile) / 2), tile);
  writePng(`android/app/src/main/res/${splashDir}/splash.png`, canvas);
}

console.log('Generated PWA, Android launcher and splash icons from logo.png');
