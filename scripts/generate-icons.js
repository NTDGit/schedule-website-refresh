const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const outDir = path.join(__dirname, "..", "icons");
fs.mkdirSync(outDir, { recursive: true });

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

const crc32 = (buffer) => {
  let c = 0xffffffff;
  for (const byte of buffer) {
    c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
};

const chunk = (type, data) => {
  const typeBuffer = Buffer.from(type);
  const length = Buffer.alloc(4);
  const crc = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
};

const setPixel = (pixels, size, x, y, color) => {
  if (x < 0 || y < 0 || x >= size || y >= size) {
    return;
  }
  const offset = (y * size + x) * 4;
  pixels[offset] = color[0];
  pixels[offset + 1] = color[1];
  pixels[offset + 2] = color[2];
  pixels[offset + 3] = color[3];
};

const blendPixel = (pixels, size, x, y, color, alpha) => {
  if (x < 0 || y < 0 || x >= size || y >= size) {
    return;
  }
  const offset = (y * size + x) * 4;
  const sourceAlpha = (color[3] / 255) * alpha;
  const targetAlpha = pixels[offset + 3] / 255;
  const outAlpha = sourceAlpha + targetAlpha * (1 - sourceAlpha);
  if (outAlpha <= 0) {
    return;
  }
  pixels[offset] = Math.round((color[0] * sourceAlpha + pixels[offset] * targetAlpha * (1 - sourceAlpha)) / outAlpha);
  pixels[offset + 1] = Math.round((color[1] * sourceAlpha + pixels[offset + 1] * targetAlpha * (1 - sourceAlpha)) / outAlpha);
  pixels[offset + 2] = Math.round((color[2] * sourceAlpha + pixels[offset + 2] * targetAlpha * (1 - sourceAlpha)) / outAlpha);
  pixels[offset + 3] = Math.round(outAlpha * 255);
};

const drawCircle = (pixels, size, cx, cy, radius, color) => {
  const minX = Math.floor(cx - radius - 1);
  const maxX = Math.ceil(cx + radius + 1);
  const minY = Math.floor(cy - radius - 1);
  const maxY = Math.ceil(cy + radius + 1);
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const distance = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const alpha = Math.max(0, Math.min(1, radius + 0.5 - distance));
      if (alpha > 0) {
        blendPixel(pixels, size, x, y, color, alpha);
      }
    }
  }
};

const drawArc = (pixels, size, cx, cy, radius, start, end, thickness, color) => {
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const distance = Math.hypot(dx, dy);
      const ring = Math.max(0, 1 - Math.abs(distance - radius) / (thickness / 2));
      if (ring <= 0) {
        continue;
      }
      let angle = Math.atan2(dy, dx);
      if (angle < 0) {
        angle += Math.PI * 2;
      }
      const inside = start < end ? angle >= start && angle <= end : angle >= start || angle <= end;
      if (inside) {
        blendPixel(pixels, size, x, y, color, ring);
      }
    }
  }
};

const drawLine = (pixels, size, x1, y1, x2, y2, thickness, color) => {
  const minX = Math.floor(Math.min(x1, x2) - thickness);
  const maxX = Math.ceil(Math.max(x1, x2) + thickness);
  const minY = Math.floor(Math.min(y1, y2) - thickness);
  const maxY = Math.ceil(Math.max(y1, y2) + thickness);
  const lengthSquared = (x2 - x1) ** 2 + (y2 - y1) ** 2;
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const t = Math.max(0, Math.min(1, ((x + 0.5 - x1) * (x2 - x1) + (y + 0.5 - y1) * (y2 - y1)) / lengthSquared));
      const px = x1 + t * (x2 - x1);
      const py = y1 + t * (y2 - y1);
      const distance = Math.hypot(x + 0.5 - px, y + 0.5 - py);
      const alpha = Math.max(0, Math.min(1, thickness / 2 + 0.5 - distance));
      if (alpha > 0) {
        blendPixel(pixels, size, x, y, color, alpha);
      }
    }
  }
};

const createIcon = (size) => {
  const pixels = Buffer.alloc(size * size * 4);
  const center = size / 2;
  const radius = size * 0.36;

  drawCircle(pixels, size, center, center, size * 0.48, [245, 247, 251, 255]);
  drawCircle(pixels, size, center, center, size * 0.42, [20, 108, 148, 255]);
  drawCircle(pixels, size, center, center, size * 0.31, [255, 255, 255, 255]);
  drawArc(pixels, size, center, center, radius, Math.PI * 0.16, Math.PI * 1.74, size * 0.09, [20, 108, 148, 255]);

  const arrowX = center + radius * Math.cos(Math.PI * 0.16);
  const arrowY = center + radius * Math.sin(Math.PI * 0.16);
  drawLine(pixels, size, arrowX, arrowY, arrowX - size * 0.03, arrowY - size * 0.12, size * 0.06, [20, 108, 148, 255]);
  drawLine(pixels, size, arrowX, arrowY, arrowX - size * 0.12, arrowY + size * 0.01, size * 0.06, [20, 108, 148, 255]);
  drawLine(pixels, size, center, center, center, center - size * 0.18, size * 0.045, [23, 32, 51, 255]);
  drawLine(pixels, size, center, center, center + size * 0.14, center + size * 0.08, size * 0.045, [23, 32, 51, 255]);
  drawCircle(pixels, size, center, center, size * 0.04, [242, 159, 5, 255]);

  const rawRows = [];
  for (let y = 0; y < size; y += 1) {
    rawRows.push(Buffer.from([0]));
    rawRows.push(pixels.subarray(y * size * 4, (y + 1) * size * 4));
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(Buffer.concat(rawRows))),
    chunk("IEND", Buffer.alloc(0))
  ]);
};

for (const size of [16, 32, 48, 128]) {
  fs.writeFileSync(path.join(outDir, `icon-${size}.png`), createIcon(size));
}
