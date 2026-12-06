// Read-only verification against the actual checked-out source blobs and line positions.
// Run from the repository root. No npm dependencies are needed.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';

const ROOT = process.cwd();
const catalog = JSON.parse(readFileSync(resolve(ROOT,'tools/ru-baseline/registry-ru.json'),'utf8'));
const COMMIT = '29df388a4a234142648fa6a076c015a0f46c2671';
assert.equal(catalog.control_commit, COMMIT);
assert.equal(catalog.entries.length, 467);
assert.equal(catalog.record_count,467);
assert.equal(new Set(catalog.entries.map(e=>e.id)).size,467);
execFileSync('git',['merge-base','--is-ancestor',COMMIT,'HEAD'],{stdio:'inherit'});
const source = new Map();
for(const f of catalog.verification.files) {
  const data = readFileSync(resolve(ROOT,f.file));
  const blob = createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');
  assert.equal(blob,f.blob_sha,`Source blob differs: ${f.file}`);
  source.set(f.file,data.toString('utf8').split('\n'));
  assert.equal(catalog.entries.filter(e=>e.source_locations[0].file===f.file).length,f.record_count,`${f.file}: count`);
}
for(const e of catalog.entries) {
  assert(e.id && e.source_locations.length && typeof e.original_ru==='string' && e.purpose);
  assert(Array.isArray(e.dynamic_variables));
  const raw = e.source_kind==='template_fragment' ? e.source_literal.slice(1,-1) : e.source_literal;
  for(const loc of e.source_locations) {
    const line=source.get(loc.file)?.[loc.line-1];
    assert(line?.includes(raw),`${e.id}: source literal not found at ${loc.file}:${loc.line}`);
    if(loc.file.endsWith('assets.json') && loc.pointer) {
      const a = JSON.parse(source.get(loc.file).join('\n'));
      const path=loc.pointer.replace(/\[(\d+)\]/g,'.$1').split('.');
      const actual=path.reduce((v,k)=>v[k],a);
      assert.equal(actual,e.original_ru,`${e.id}: asset key ${loc.pointer}`);
    }
  }
  for(const nested of e.nested_translatable_ids) assert(catalog.entries.some(x=>x.id===nested),`${e.id}: missing child ${nested}`);
}
assert.equal(catalog.entries.filter(e=>e.role==='Совет при тяге').length,40);
assert.equal(catalog.entries.filter(e=>e.role==='Название медицинской карточки').length,19);
assert.equal(catalog.entries.filter(e=>e.role==='Название достижения').length,9);
console.log(`Registry verified: ${catalog.entries.length} entries, ${source.size} unchanged source blobs, all literal locations present.`);
