import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, net, protocol, safeStorage, screen, session, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { openDatabase } from './db.js';
import { Store } from './store.js';
import { Library } from './library.js';
import { createApi, resolveTheme } from './api.js';
import { THEME_LOOK } from '../shared/themes.js';
import { createHandler } from './protocol.js';
import { pdfName, printPage } from './print.js';
import { Updates } from './updates.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.dirname(here);
const BAR_HEIGHT = 40;
const lookOf = (theme) => THEME_LOOK[resolveTheme(theme)];
const overlay = (theme) => {
  const look = lookOf(theme);
  return { color: look.bar, symbolColor: look.symbols, height: BAR_HEIGHT - 1 };
};
// Anything else is shown in its folder instead of being run.
const OPENABLE = /^\.(pdf|epub|txt|md|markdown|docx?|xlsx?|pptx?|odt|ods|odp|rtf|csv|png|jpe?g|gif|webp|bmp|avif|heic|mp3|wav|m4a|mp4|mov)$/i;
const READING_FILTER = [{ name: 'PDF, EPUB, text or Markdown', extensions: ['pdf', 'epub', 'txt', 'md', 'markdown'] }];

app.setPath('userData', app.commandLine.getSwitchValue('user-data-dir') || path.join(app.getPath('appData'), 'SchoolAid'));
app.setAppUserModelId('SchoolAid.Desktop');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

let win = null;
let store = null;
let library = null;
let updates = null;
let api = null;
const prints = new Map();

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(start).catch((err) => {
    dialog.showErrorBox('School Aid could not start', err.message);
    app.exit(1);
  });
}

const send = (name, value) => { if (win && !win.isDestroyed()) win.webContents.send('event', name, value); };

const timers = [];
const secrets = {
  encrypt(text) {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows could not protect this secret, so it was not saved.');
    return safeStorage.encryptString(text).toString('base64');
  },
  decrypt(text) {
    try {
      return safeStorage.decryptString(Buffer.from(text, 'base64'));
    } catch {
      throw new Error('A saved key or calendar address can’t be read by this Windows account. Enter it again.');
    }
  },
};

function start() {
  const data = app.getPath('userData');
  fs.mkdirSync(data, { recursive: true });
  store = new Store(openDatabase(path.join(data, 'school-aid.db')));
  library = new Library(store, path.join(data, 'library'), { onChange: () => send('data') });
  updates = new Updates({ version: app.getVersion(), packaged: app.isPackaged });
  updates.on('change', (value) => send('update', value));
  api = createApi({
    store, library, secrets, updates, docsDir: app.getAppPath(),
    fetcher: (url, options) => net.fetch(url, { credentials: 'omit', ...options }),
    notify(name, value) {
      if (name === 'theme' && win) {
        win.setTitleBarOverlay(overlay(value));
        win.setBackgroundColor(lookOf(value).back);
      }
      send(name, value);
    },
  });
  Object.assign(api, windowApi());

  protocol.handle('app', createHandler({
    store, library, prints, main: path.join(src, 'renderer'),
    roots: new Map([['shared', path.join(src, 'shared')], ['pdfjs', path.join(app.getAppPath(), 'node_modules', 'pdfjs-dist')]]),
  }));
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, done) => done(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  Menu.setApplicationMenu(null);

  ipcMain.handle('call', async (event, name, args) => {
    if (!event.senderFrame?.url.startsWith('app://school/')) return { ok: false, error: 'Not allowed.' };
    if (!Object.hasOwn(api, name)) return { ok: false, error: `Unknown request: ${name}` };
    try {
      return { ok: true, value: await api[name](...args) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  library.sweep();
  library.resume();
  openWindow();
  if (app.isPackaged) updates.start({ background: !app.commandLine.hasSwitch('unseen-window') });
  timers.push(setTimeout(() => api.syncDue(true), 2500), setInterval(() => api.syncDue(), 15 * 60_000));
}

function openWindow() {
  const saved = store.setting('window');
  const theme = api.settings().theme;
  const onScreen = saved && screen.getAllDisplays().some(({ workArea: a }) => (
    saved.x < a.x + a.width - 80 && saved.x + saved.width > a.x + 80 && saved.y >= a.y - 10 && saved.y < a.y + a.height - 60));
  // Used by the interface check so it never gets in the way of what's on screen.
  const unseen = app.commandLine.hasSwitch('unseen-window');
  win = new BrowserWindow({
    width: saved?.width ?? 1320, height: saved?.height ?? 860, minWidth: 960, minHeight: 640,
    ...(onScreen ? { x: saved.x, y: saved.y } : {}),
    ...(unseen ? { x: 60, y: 60, opacity: 0, skipTaskbar: true, focusable: false } : {}),
    show: false, title: 'School Aid', backgroundColor: lookOf(theme).back, icon: path.join(src, 'assets', 'icon.ico'),
    titleBarStyle: 'hidden', titleBarOverlay: overlay(theme),
    webPreferences: { preload: path.join(here, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: true, backgroundThrottling: !unseen },
  });
  if (unseen) win.setIgnoreMouseEvents(true);
  else if (saved?.maximized) win.maximize();
  win.once('ready-to-show', () => (unseen ? win.showInactive() : win.show()));
  win.on('close', () => {
    if (!unseen) store.setSetting('window', { ...win.getNormalBounds(), maximized: win.isMaximized() });
  });
  win.on('closed', () => { win = null; });

  const page = win.webContents;
  page.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  page.on('will-navigate', (event) => event.preventDefault());
  page.on('context-menu', (_event, p) => {
    const items = p.dictionarySuggestions.slice(0, 4).map((word) => ({ label: word, click: () => page.replaceMisspelling(word) }));
    if (items.length) items.push({ type: 'separator' });
    if (p.isEditable) items.push({ role: 'cut', enabled: p.editFlags.canCut }, { role: 'copy', enabled: p.editFlags.canCopy }, { role: 'paste', enabled: p.editFlags.canPaste });
    else if (p.selectionText.trim()) items.push({ role: 'copy' });
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  });
  page.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !input.control) return;
    const step = { '=': 0.5, '+': 0.5, '-': -0.5 }[input.key];
    if (step) page.setZoomLevel(Math.min(3, Math.max(-3, page.getZoomLevel() + step)));
    else if (input.key === '0') page.setZoomLevel(0);
    else return;
    event.preventDefault();
  });
  win.loadURL('app://school/');
}

// Requests that need Windows itself: file pickers, printing, the clipboard.
function windowApi() {
  const pick = async (options) => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, options);
    return canceled ? [] : filePaths;
  };
  const withPage = async (guide, use) => {
    const token = randomUUID();
    prints.set(token, printPage(guide.title, guide.body));
    const hidden = new BrowserWindow({ show: false, width: 850, height: 1100, webPreferences: { sandbox: true, javascript: false } });
    try {
      await hidden.loadURL(`app://school/print/${token}`);
      return await use(hidden.webContents);
    } finally {
      prints.delete(token);
      hidden.destroy();
    }
  };
  const footer = '<div style="width:100%;text-align:center;font:8px sans-serif;color:#666"><span class="pageNumber"></span> of <span class="totalPages"></span></div>';

  return {
    pickFiles: (kind) => pick({
      title: kind === 'reading' ? 'Add readings' : 'Attach files', properties: ['openFile', 'multiSelections'], filters: kind === 'reading' ? READING_FILTER : [],
    }),
    async chooseCalendar(options) {
      const [file] = await pick({ title: 'Import a calendar file', properties: ['openFile'], filters: [{ name: 'Calendar', extensions: ['ics', 'ical'] }] });
      return file ? api.addFeedFile({ ...options, bytes: await fs.promises.readFile(file), fileName: path.basename(file) }) : null;
    },
    async chooseStudyFile() {
      const [file] = await pick({ title: 'Import study material', properties: ['openFile'], filters: [{ name: 'JSON or Markdown', extensions: ['json', 'md', 'markdown', 'txt'] }] });
      if (!file) return null;
      if ((await fs.promises.stat(file)).size > 10 * 1024 * 1024) throw new Error('That file is too large to be study material.');
      return fs.promises.readFile(file, 'utf8');
    },
    async openFile(id) {
      const file = store.file(id);
      if (!file) throw new Error('That file no longer exists.');
      const where = library.pathOf(file);
      if (!OPENABLE.test(path.extname(where))) {
        shell.showItemInFolder(where);
        return;
      }
      if (await shell.openPath(where)) throw new Error(`Windows could not open ${file.file_name}.`);
    },
    async saveGuidePdf(id) {
      const guide = store.guide(id);
      const { canceled, filePath } = await dialog.showSaveDialog(win, {
        title: 'Save as PDF', defaultPath: path.join(app.getPath('documents'), pdfName(guide.title)), filters: [{ name: 'PDF', extensions: ['pdf'] }],
      });
      if (canceled) return null;
      const bytes = await withPage(guide, (contents) => contents.printToPDF({ preferCSSPageSize: true, printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: footer }));
      try {
        await fs.promises.writeFile(filePath, bytes);
      } catch {
        throw new Error('That PDF could not be saved. If it is open in another program, close it and try again.');
      }
      return filePath;
    },
    printGuide: (id) => withPage(store.guide(id), (contents) => new Promise((resolve, reject) => {
      contents.print({ printBackground: true }, (ok, reason) => {
        if (ok || /cancel/i.test(reason)) resolve(ok);
        else reject(new Error('Windows could not print this. Check that a printer is set up, or save it as a PDF.'));
      });
    })),
    showSaved(file) { shell.showItemInFolder(String(file)); },
    copyText(text) { clipboard.writeText(String(text)); },
    about: () => ({ version: app.getVersion(), folder: app.getPath('userData') }),
    async openDataFolder() { await shell.openPath(app.getPath('userData')); },
  };
}

app.on('window-all-closed', () => app.quit());
let closed = false;
app.on('will-quit', async (event) => {
  if (closed) return;
  event.preventDefault();
  timers.forEach(clearTimeout);
  updates?.stop();
  try {
    await library?.close();
    store?.db.close();
  } finally {
    closed = true;
    app.quit();
  }
});
