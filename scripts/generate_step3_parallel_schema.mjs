import fs from 'node:fs/promises';
import path from 'node:path';

const repositoryRoot = path.resolve(import.meta.dirname, '..');
const sourcePath = path.resolve(repositoryRoot, '..', 'supabase-schema.md');
const outputPath = path.join(repositoryRoot, 'supabase', 'migrations', '20261122_step3_parallel_salon_v2_schema.sql');
const markdown = await fs.readFile(sourcePath, 'utf8');

const start = markdown.indexOf('### 4.1 Extensions, utility functions, and role helpers');
const end = markdown.indexOf('### 4.10 Updated-at triggers and safe public projections');
if (start < 0 || end <= start) throw new Error('Could not locate authoritative schema sections 4.1–4.9.');

const section = markdown.slice(start, end);
const blocks = [...section.matchAll(/```sql\s*([\s\S]*?)```/g)].map((match) => match[1].trim());
if (blocks.length !== 9) throw new Error(`Expected 9 authoritative SQL blocks, found ${blocks.length}.`);

const transformed = blocks
  .join('\n\n')
  .replace(/^begin;\s*$/gm, '')
  .replace(/^commit;\s*$/gm, '')
  .replaceAll('public.', 'salon_v2.');

const header = `-- Generated from ../../supabase-schema.md sections 4.1-4.9.\n-- Phase 1 is additive: it does not rename, update, or delete any public table or row.\n-- The application remains on the legacy public schema until a later verified cutover.\n\nbegin;\n\ncreate schema if not exists salon_v2;\nrevoke all on schema salon_v2 from anon, authenticated;\ngrant usage on schema salon_v2 to service_role;\n\n`;
const footer = `\n\ngrant all privileges on all tables in schema salon_v2 to service_role;\ngrant all privileges on all sequences in schema salon_v2 to service_role;\ngrant execute on all functions in schema salon_v2 to service_role;\n\ncommit;\n`;

await fs.writeFile(outputPath, `${header}${transformed}${footer}`, 'utf8');
console.log(JSON.stringify({ output_file: outputPath, sql_blocks: blocks.length, bytes: Buffer.byteLength(header + transformed + footer) }, null, 2));
