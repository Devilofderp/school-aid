import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApi } from '../src/main/api.js';
import { openDatabase } from '../src/main/db.js';
import { Store } from '../src/main/store.js';
import { Updates, friendlyUpdateError } from '../src/main/updates.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

class FakeUpdater extends EventEmitter {
  checks = 0;
  installed = [];
  nextCheck = async () => {};
  checkForUpdates() {
    this.checks++;
    return this.nextCheck();
  }
  quitAndInstall(silent, forceRun) {
    this.installed.push([silent, forceRun]);
  }
}

test('unpackaged mode is a safe no-op for start, check and install', async () => {
  const fake = new FakeUpdater();
  const updates = new Updates({ version: '1.0.0', packaged: false, updater: fake });
  assert.deepEqual(updates.snapshot(), {
    status: 'unpackaged',
    currentVersion: '1.0.0',
    availableVersion: null,
    progress: null,
    error: null,
    packaged: false,
  });
  updates.start();
  const after = await updates.check({ manual: true });
  assert.equal(after.status, 'unpackaged');
  assert.equal(fake.checks, 0);
  assert.equal(updates.install(), false);
  assert.deepEqual(fake.installed, []);
  updates.stop();
});

test('packaged updater tracks check, download progress, ready and quitAndInstall', async () => {
  const fake = new FakeUpdater();
  fake.nextCheck = async () => {
    fake.emit('checking-for-update');
    fake.emit('update-available', { version: '1.1.0' });
    fake.emit('download-progress', { percent: 42.4 });
    fake.emit('download-progress', { percent: 42.1 });
    fake.emit('update-downloaded', { version: '1.1.0' });
    return { updateInfo: { version: '1.1.0' } };
  };

  const updates = new Updates({ version: '1.0.0', packaged: true, updater: fake });
  const seen = [];
  updates.on('change', (s) => seen.push(`${s.status}:${s.progress ?? ''}:${s.availableVersion ?? ''}`));

  const snap = await updates.check({ manual: true });
  assert.equal(snap.status, 'ready');
  assert.equal(snap.availableVersion, '1.1.0');
  assert.equal(snap.progress, 100);
  assert.equal(fake.autoDownload, true);
  assert.equal(fake.autoInstallOnAppQuit, true);
  assert.equal(fake.disableWebInstaller, true);
  assert.deepEqual(seen, ['checking::', 'available:0:1.1.0', 'available:42:1.1.0', 'ready:100:1.1.0']);

  // Once ready, another check does not re-hit the network.
  await updates.check({ manual: true });
  assert.equal(fake.checks, 1);

  assert.equal(updates.install(), true);
  assert.deepEqual(fake.installed, [[true, true]]);
});

test('background errors stay silent while manual checks show a friendly error', async () => {
  const fake = new FakeUpdater();
  fake.nextCheck = async () => {
    const err = new Error('net::ERR_INTERNET_DISCONNECTED');
    fake.emit('error', err);
    throw err;
  };
  const updates = new Updates({ version: '1.0.0', packaged: true, updater: fake, interval: 60_000 });
  updates.start();
  await new Promise((r) => { setTimeout(r, 20); });
  updates.stop();

  assert.equal(updates.snapshot().status, 'idle');
  assert.equal(updates.snapshot().error, null);

  const manual = await updates.check({ manual: true });
  assert.equal(manual.status, 'error');
  assert.match(manual.error, /internet connection/i);

  assert.match(friendlyUpdateError(new Error('HttpError: 404 Cannot find latest.yml')), /No published update/i);
  assert.match(friendlyUpdateError(new Error('unexpected parse issue')), /Try again later/i);
});

test('manual up-to-date reports up-to-date while background stays idle', async () => {
  const fake = new FakeUpdater();
  fake.nextCheck = async () => {
    fake.emit('checking-for-update');
    fake.emit('update-not-available', { version: '1.0.0' });
  };
  const updates = new Updates({ version: '1.0.0', packaged: true, updater: fake });
  await updates.check({ manual: false });
  assert.equal(updates.snapshot().status, 'idle');

  const after = await updates.check({ manual: true });
  assert.equal(after.status, 'up-to-date');
});

test('API exposes update methods and falls back safely when updates is omitted', async () => {
  const db = openDatabase(':memory:');
  const store = new Store(db);
  const library = { sweep() {} };
  const secrets = { encrypt: (s) => s, decrypt: (s) => s };

  const fallbackApi = createApi({ store, library, secrets });
  assert.equal(fallbackApi.updateState().status, 'unpackaged');
  assert.equal((await fallbackApi.checkForUpdates()).status, 'unpackaged');
  assert.equal(fallbackApi.installUpdate(), false);

  const fake = new FakeUpdater();
  fake.nextCheck = async () => {
    fake.emit('update-downloaded', { version: '1.2.0' });
  };
  const updates = new Updates({ version: '1.0.0', packaged: true, updater: fake });
  const wiredApi = createApi({ store, library, secrets, updates });

  assert.equal(wiredApi.updateState().status, 'idle');
  const next = await wiredApi.checkForUpdates();
  assert.equal(next.status, 'ready');
  assert.equal(next.availableVersion, '1.2.0');
  assert.equal(wiredApi.installUpdate(), true);
  assert.deepEqual(fake.installed, [[true, true]]);
  db.close();
});

test('package.json publish config and packaging exclusions allow electron-updater', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.deepEqual(pkg.build.publish, {
    provider: 'github',
    owner: 'Devilofderp',
    repo: 'school-aid',
  });
  assert.ok(pkg.dependencies['electron-updater']);
  assert.equal(
    pkg.build.files.some((entry) => entry.startsWith('node_modules/')),
    false,
    'positive node_modules globs must not restrict auto-included runtime dependencies',
  );
});
