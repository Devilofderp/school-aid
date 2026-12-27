// Keeps an installed copy up to date from GitHub Releases (configured under "build.publish"
// in package.json): checks on startup and periodically, downloads in the background, and
// installs on restart or quit. Safely does nothing when unpackaged or offline.
import electronUpdater from 'electron-updater';
import { EventEmitter } from 'node:events';

export const CHECK_EVERY = 4 * 60 * 60 * 1000;
const QUIET_LOGGER = { info() {}, warn() {}, error() {}, debug() {} };

export function friendlyUpdateError(err) {
  const message = String(err?.message ?? err ?? '');
  if (/ERR_INTERNET_DISCONNECTED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNREFUSED|ECONNRESET|ERR_NAME_NOT_RESOLVED|ERR_CONNECTION|network|fetch failed|net::/i.test(message)) {
    return 'Could not reach GitHub. Check your internet connection and try again.';
  }
  if (/404|Cannot find latest\.yml|No published versions/i.test(message)) {
    return 'No published update was found yet.';
  }
  return 'Could not check for updates right now. Try again later.';
}

export class Updates extends EventEmitter {
  #updater;
  #interval;
  #timer = null;
  #bound = false;
  #checking = false;
  #manual = false;
  #state;

  constructor({ version = '0.0.0', packaged = false, updater = electronUpdater.autoUpdater, interval = CHECK_EVERY } = {}) {
    super();
    this.#updater = updater;
    this.#interval = interval;
    this.#state = {
      status: packaged ? 'idle' : 'unpackaged',
      currentVersion: String(version),
      availableVersion: null,
      progress: null,
      error: null,
      packaged: Boolean(packaged),
    };
  }

  snapshot() {
    return { ...this.#state };
  }

  #set(patch) {
    const next = { ...this.#state, ...patch };
    const changed = Object.keys(next).some((k) => next[k] !== this.#state[k]);
    this.#state = next;
    if (changed) this.emit('change', this.snapshot());
  }

  #bind() {
    if (this.#bound || !this.#updater) return;
    this.#bound = true;
    const u = this.#updater;
    u.logger = QUIET_LOGGER;
    u.autoDownload = true;
    u.autoInstallOnAppQuit = true;
    u.disableWebInstaller = true;

    u.on('checking-for-update', () => {
      if (this.#state.status === 'ready') return;
      this.#set({ status: 'checking', progress: null, error: null });
    });
    u.on('update-available', (info) => {
      this.#checking = false;
      if (this.#state.status === 'ready') return;
      this.#set({
        status: 'available',
        availableVersion: info?.version ? String(info.version) : null,
        progress: 0,
        error: null,
      });
    });
    u.on('download-progress', (info) => {
      if (this.#state.status !== 'available') return;
      const pct = Math.max(0, Math.min(100, Math.round(Number(info?.percent) || 0)));
      if (pct !== this.#state.progress) this.#set({ progress: pct });
    });
    u.on('update-downloaded', (info) => {
      this.#checking = false;
      this.#manual = false;
      this.#set({
        status: 'ready',
        availableVersion: info?.version ? String(info.version) : this.#state.availableVersion,
        progress: 100,
        error: null,
      });
    });
    u.on('update-not-available', () => {
      const wasManual = this.#manual;
      this.#checking = false;
      this.#manual = false;
      if (this.#state.status === 'ready') return;
      this.#set({
        status: wasManual ? 'up-to-date' : 'idle',
        availableVersion: null,
        progress: null,
        error: null,
      });
    });
    u.on('error', (err) => this.#handleError(err));
  }

  #handleError(err) {
    const wasManual = this.#manual;
    this.#checking = false;
    this.#manual = false;
    if (this.#state.status === 'ready') return;
    if (wasManual) {
      this.#set({ status: 'error', progress: null, error: friendlyUpdateError(err) });
    } else {
      // Background check failed (offline or no release yet): stay quiet and try again later.
      this.#set({ status: 'idle', progress: null, error: null });
    }
  }

  start({ background = true } = {}) {
    if (!this.#state.packaged) return;
    this.#bind();
    if (!background) return;
    void this.check({ manual: false });
    this.#timer = setInterval(() => { void this.check({ manual: false }); }, this.#interval);
    this.#timer.unref?.();
  }

  async check({ manual = true } = {}) {
    if (!this.#state.packaged) return this.snapshot();
    if (this.#state.status === 'ready' || this.#state.status === 'available') return this.snapshot();
    if (this.#checking) {
      if (manual) this.#manual = true;
      return this.snapshot();
    }
    this.#bind();
    this.#checking = true;
    this.#manual = Boolean(manual);
    if (manual) this.#set({ status: 'checking', progress: null, error: null });
    try {
      const result = await this.#updater.checkForUpdates();
      result?.downloadPromise?.catch(() => {});
    } catch (err) {
      if (this.#checking || this.#state.status === 'available') this.#handleError(err);
    }
    return this.snapshot();
  }

  // Installs silently and reopens the app when finished.
  install() {
    if (!this.#state.packaged || this.#state.status !== 'ready') return false;
    this.#updater.quitAndInstall(true, true);
    return true;
  }

  stop() {
    if (this.#timer) {
      clearInterval(this.#timer);
      this.#timer = null;
    }
  }
}
