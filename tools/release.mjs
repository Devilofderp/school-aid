// Builds the installer and publishes it as a GitHub release, which installed copies update from.
// electron-builder's own publishing sends its uploads at once and they race to create the release.
import { build } from 'electron-builder';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const { version } = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const tag = `v${version}`;
const installer = `dist/School-Aid-Setup-${version}.exe`;

await build({ publish: 'never' });

execFileSync('gh', [
  'release', 'create', tag,
  installer, `${installer}.blockmap`, 'dist/latest.yml',
  '--title', `School Aid ${tag}`,
  '--latest',
  '--notes', '',
], { stdio: 'inherit' });
