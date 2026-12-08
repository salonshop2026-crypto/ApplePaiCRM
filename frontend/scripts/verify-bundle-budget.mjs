import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {gzipSync} from 'node:zlib';
const root=path.resolve(import.meta.dirname,'..',process.env.RELEASE_DIST_DIR||'dist');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'.vite/manifest.json'),'utf8'));
const entry=Object.entries(manifest).find(([,row])=>row.isEntry);assert.ok(entry,'Build manifest has an entry');
const initial=new Set();function add(key){if(initial.has(key))return;initial.add(key);for(const dependency of manifest[key].imports||[])add(dependency);}add(entry[0]);
const files=[...initial].map(key=>manifest[key].file).filter(file=>file.endsWith('.js'));let raw=0,gzip=0;
for(const file of files){const bytes=fs.readFileSync(path.join(root,file));raw+=bytes.length;gzip+=gzipSync(bytes).length;}
const lazyPages=Object.entries(manifest).filter(([key,row])=>key.includes('/pages/')&&row.isDynamicEntry);
assert.ok(lazyPages.length>=20,'Most pages must be separate dynamic entries');
assert.ok(!files.some(file=>/Reports|PaymentsTally|jspdf|html2canvas/i.test(file)),'Reports/PDF code must not be an initial static import');
// Guards growth against the measured pre-split ~829k gzip single application bundle.
assert.ok(gzip<=350000,`Initial JavaScript gzip budget exceeded: ${gzip} bytes (budget 350000)`);
const result={initialJavascriptBytes:raw,initialJavascriptGzipBytes:gzip,lazyPageEntries:lazyPages.length,files,budgetGzipBytes:350000};
fs.writeFileSync(path.join(root,'bundle-budget.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
