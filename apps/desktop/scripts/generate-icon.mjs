import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const SIZE = 256;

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
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function insideRoundedRect(x, y, rx, ry, rw, rh, radius) {
  if (x < rx || x >= rx + rw || y < ry || y >= ry + rh) return false;
  const cx = Math.max(rx + radius, Math.min(rx + rw - radius - 1, x));
  const cy = Math.max(ry + radius, Math.min(ry + rh - radius - 1, y));
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

export function generateDesktopIcon(outputPath) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });

  const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
  for (let y = 0; y < SIZE; y++) {
    const rowStart = y * (SIZE * 4 + 1);
    raw[rowStart] = 0; // PNG filter: None
    for (let x = 0; x < SIZE; x++) {
      const idx = rowStart + 1 + x * 4;
      const inBg = insideRoundedRect(x, y, 12, 12, SIZE - 24, SIZE - 24, 48);
      if (!inBg) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }

      // Indigo gradient background (#4F46E5 -> #312E81)
      const t = (x + y) / (SIZE * 2);
      let r = Math.round(79 * (1 - t) + 49 * t);
      let g = Math.round(70 * (1 - t) + 46 * t);
      let b = Math.round(229 * (1 - t) + 129 * t);
      const a = 255;

      // White tablet frame in center
      const inTabletOuter = insideRoundedRect(x, y, 58, 44, 140, 168, 16);
      const inTabletInner = insideRoundedRect(x, y, 70, 62, 116, 124, 8);
      const inHomeDot = (x - 128) * (x - 128) + (y - 199) * (y - 199) <= 25;

      if (inTabletOuter && !inTabletInner && !inHomeDot) {
        r = 255;
        g = 255;
        b = 255;
      } else if (inHomeDot) {
        r = 165;
        g = 180;
        b = 252;
      } else if (inTabletInner) {
        // Checkmark / status accent bars inside screen
        const inHeaderBar = insideRoundedRect(x, y, 84, 78, 88, 18, 6);
        const inCardLeft = insideRoundedRect(x, y, 84, 108, 40, 62, 6);
        const inCardRight = insideRoundedRect(x, y, 132, 108, 40, 62, 6);
        if (inHeaderBar) {
          r = 52;
          g = 211;
          b = 153;
        } else if (inCardLeft || inCardRight) {
          r = 224;
          g = 231;
          b = 255;
        }
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(SIZE, 0);
  ihdr.writeUInt32BE(SIZE, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 9 });
  const pngBuffer = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);

  // Wrap 256x256 PNG inside Windows .ico container
  const icoHeader = Buffer.alloc(6);
  icoHeader.writeUInt16LE(0, 0); // reserved
  icoHeader.writeUInt16LE(1, 2); // type = icon
  icoHeader.writeUInt16LE(1, 4); // count = 1

  const entry = Buffer.alloc(16);
  entry[0] = 0; // width 256
  entry[1] = 0; // height 256
  entry[2] = 0; // color count
  entry[3] = 0; // reserved
  entry.writeUInt16LE(1, 4); // planes
  entry.writeUInt16LE(32, 6); // bpp
  entry.writeUInt32LE(pngBuffer.length, 8); // bytes
  entry.writeUInt32LE(icoHeader.length + entry.length, 12); // offset

  fs.writeFileSync(outputPath, Buffer.concat([icoHeader, entry, pngBuffer]));
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const target = path.resolve(process.cwd(), 'assets/icon.ico');
  generateDesktopIcon(target);
  console.log(`Generated desktop icon at ${target}`);
}
