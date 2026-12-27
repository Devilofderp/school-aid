import { parentPort, workerData } from 'node:worker_threads';
import { extractFile } from './extract.js';

try {
  parentPort.postMessage({ ok: true, result: await extractFile(workerData.file, workerData.format) });
} catch (err) {
  parentPort.postMessage({ ok: false, error: err.message });
}
