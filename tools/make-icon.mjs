// Draws the app icon and packs it as an .ico with every size Windows asks for.
import { app, BrowserWindow, nativeImage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2a2f47"/><stop offset="1" stop-color="#12141f"/></linearGradient></defs>
<rect width="256" height="256" rx="56" fill="url(#g)"/>
<path d="M36 68c36-12 66-8 92 12 26-20 56-24 92-12v122c-36-12-66-8-92 12-26-20-56-24-92-12z" fill="#a093ff"/>
<path d="M128 80v122" stroke="#1a1d2b" stroke-width="10"/>
<path d="M150 134l18 19 33-42" fill="none" stroke="#1a1d2b" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];

app.setPath('userData', path.join(app.getPath('temp'), `school-aid-icon-${process.pid}`));
// Waiting for `ready` at the top level would block it from ever firing.
app.whenReady().then(draw).catch((err) => { console.error(err); app.exit(1); });

async function draw() {
  const win = new BrowserWindow({ width: 512, height: 512, show: false, frame: false, transparent: true, webPreferences: { offscreen: true } });
  await win.loadURL(`data:text/html,${encodeURIComponent(`<body style="margin:0;background:transparent">${svg}</body>`)}`);
  await new Promise((r) => { setTimeout(r, 400); });
  const shot = await win.webContents.capturePage({ x: 0, y: 0, width: 256, height: 256 });
  const pngs = SIZES.map((size) => nativeImage.createFromBuffer(shot.toPNG()).resize({ width: size, height: size, quality: 'best' }).toPNG());

  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pngs.length, 4);
  let offset = head.length;
  pngs.forEach((png, i) => {
    const at = 6 + i * 16;
    head.writeUInt8(SIZES[i] % 256, at);
    head.writeUInt8(SIZES[i] % 256, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  fs.mkdirSync(path.join(root, 'src', 'assets'), { recursive: true });
  fs.writeFileSync(path.join(root, 'src', 'assets', 'icon.ico'), Buffer.concat([head, ...pngs]));
  app.exit(0);
}
