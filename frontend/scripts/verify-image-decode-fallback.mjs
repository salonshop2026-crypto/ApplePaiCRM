import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = fs.readFileSync(new URL('../src/services/imageUploadPolicy.ts', import.meta.url), 'utf8');
const exports = {};
let canLoadElement = true;
let revoked = 0;
let drawn = 0;

class BrowserImage {
  width = 1200;
  height = 900;
  set src(_value) {
    queueMicrotask(() => (canLoadElement ? this.onload() : this.onerror()));
  }
}

vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText, {
  exports,
  File,
  Blob,
  Error,
  Image: BrowserImage,
  URL: { createObjectURL: () => 'blob:test', revokeObjectURL: () => { revoked += 1; } },
  createImageBitmap: async () => { throw new Error('The source image could not be decoded.'); },
  document: { createElement: () => ({
    width: 0,
    height: 0,
    getContext: () => ({ drawImage: () => { drawn += 1; } }),
    toBlob: callback => callback(new Blob(['compressed'], { type: 'image/webp' })),
  }) },
});

const small = new File(['original image content'], 'photo.jpg', { type: 'image/jpeg' });
const prepared = await exports.prepareImage(small, 'service');
assert.equal(prepared.type, 'image/webp');
assert.equal(drawn, 1);
assert.equal(revoked, 1);

canLoadElement = false;
assert.equal(await exports.prepareImage(small, 'service'), small);
const large = new File([new Uint8Array(4 * 1024 * 1024 + 1)], 'large.jpg', { type: 'image/jpeg' });
await assert.rejects(() => exports.prepareImage(large, 'service'), /could not read the image/);
assert.equal(revoked, 3);

console.log('Image decode fallback checks passed: browser image, original upload, oversized error.');
