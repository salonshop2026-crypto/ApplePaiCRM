import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../src', import.meta.url));
const serverApi = fileURLToPath(new URL('../server-api', import.meta.url));
const frontendApi = fileURLToPath(new URL('../api', import.meta.url));
const rootApi = fileURLToPath(new URL('../../api', import.meta.url));
const backend = fileURLToPath(new URL('../../backend', import.meta.url));
const sourceFiles = [];
function visit(dir) {
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) visit(full);
    else if (/\.(?:[cm]?[jt]sx?|java)$/.test(item.name)) sourceFiles.push(full);
  }
}
visit(src);
visit(serverApi);
visit(frontendApi);
visit(rootApi);
visit(backend);

for (const file of sourceFiles) {
  const code = fs.readFileSync(file, 'utf8');
  assert.ok(!/supabase\s*\.\s*storage\s*\.\s*from\s*\(/.test(code), `${file} accesses Supabase file Storage`);
  assert.ok(!/storage\s*\.\s*from\s*\([^)]*\)\s*\.\s*upload\s*\(/.test(code), `${file} uploads a file to Supabase Storage`);
  assert.ok(!/readAsDataURL\s*\(|\.toDataURL\s*\(/.test(code), `${file} can persist an inline image data URL`);
  assert.ok(!/data:image\/[a-z0-9.+-]+;base64,/i.test(code), `${file} embeds a Base64 image`);
}

const uploader = fs.readFileSync(path.join(src, 'services/cloudinaryUploadService.ts'), 'utf8');
assert.match(uploader, /apiBaseUrl}\/cloudinary\/upload/, 'Image upload must reach the server Cloudinary endpoint');
assert.match(uploader, /isSalonCloudinaryUrl\(secureUrl\)/, 'Uploader must validate the returned Cloudinary URL');
console.log(`No Supabase media writes found in ${sourceFiles.length} application source files.`);
