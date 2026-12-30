import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zip } from './zip.ts'

test('makes a zip other programs can open', async () => {
  const enc = new TextEncoder()
  const b = zip([{ name: 'Café/photo-1.txt', data: enc.encode('hello') }, { name: 'text.txt', data: enc.encode('naïve') }, { name: 'empty.txt', data: new Uint8Array() }])
  const f = join(mkdtempSync(join(tmpdir(), 'zip-')), 'a.zip')
  writeFileSync(f, new Uint8Array(await b.arrayBuffer()))
  const out = execFileSync('python3', ['-I', '-c', 'import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print([(n,z.read(n).decode()) for n in z.namelist()])', f], { env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }).toString().trim()
  assert.equal(out, "[('Café/photo-1.txt', 'hello'), ('text.txt', 'naïve'), ('empty.txt', '')]")
})
