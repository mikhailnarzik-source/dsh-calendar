import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { dataFile } from '../lib/paths.mjs'
import { DATA_VERSION, MAX_ENTRIES } from '../lib/storage.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

/** Допустимые стратегии слияния файла в профиле DSH. */
const MERGE_KINDS = new Set(['byId', 'replace', 'byKey'])

/** Признаки секретов и машинного состояния: такие файлы объявлять нельзя. */
const FORBIDDEN = ['vault', 'secret', 'token', 'credential', 'password', 'keychain', 'device']

/** Прочитать package.json как байты: BOM ломается на JSON.parse, поэтому проверяем явно. */
async function readManifest() {
  const bytes = await readFile(join(ROOT, 'package.json'))
  assert.equal(
    bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf,
    false,
    'package.json без BOM',
  )
  return JSON.parse(bytes.toString('utf8'))
}

test('package.json: dsh.profile.files объявляет синхронизацию data.json', async () => {
  const manifest = await readManifest()
  const files = manifest.dsh?.profile?.files
  assert.ok(Array.isArray(files), 'dsh.profile.files — массив')
  assert.equal(files.length, 1, 'у календаря один файл данных')
  for (const entry of files) {
    assert.equal(typeof entry.path, 'string', 'path — строка')
    assert.ok(entry.path.trim() !== '', 'path не пустой')
    assert.ok(MERGE_KINDS.has(entry.merge), `merge из ${[...MERGE_KINDS].join('/')}`)
    assert.equal(typeof entry.schema, 'number', 'schema — число')
    assert.ok(Number.isInteger(entry.schema) && entry.schema > 0, 'schema — целое > 0')
    assert.equal(typeof entry.limit, 'number', 'limit — число')
    assert.ok(Number.isInteger(entry.limit) && entry.limit > 0, 'limit — целое > 0')
    for (const marker of FORBIDDEN) {
      assert.equal(entry.path.toLowerCase().includes(marker), false, `в пути нет «${marker}»`)
    }
  }
})

test('dsh.profile.files: data.json совпадает с путём из lib/paths.mjs', async () => {
  const manifest = await readManifest()
  const files = manifest.dsh.profile.files
  const paths = files.map(entry => entry.path)

  // dataFile() возвращает ~/.dsh/dsh-calendar/data.json, то есть путь от DSH home
  // такой же, как у существующего dsh.profile.settings (например, dsh-inbox/state.json).
  const file = dataFile()
  const relative = `${basename(dirname(file))}/${basename(file)}`
  assert.deepEqual(paths, [relative], 'объявлен реальный файл плагина')
  assert.match(relative, /^dsh-calendar\/data\.json$/)

  // Ограничения и версия формата берутся из кода, а не придуманы в манифесте.
  assert.equal(files[0].merge, 'byId', 'записи events/log сливаются по id')
  assert.equal(files[0].schema, DATA_VERSION, 'schema = DATA_VERSION формата файла')
  assert.equal(files[0].limit, MAX_ENTRIES, 'limit = MAX_ENTRIES из lib/storage.mjs')
})

test('package.json: существующие части dsh сохранены', async () => {
  const manifest = await readManifest()
  assert.equal(manifest.dsh?.bundle?.patch, './cordis.patch.yml')
  assert.equal(manifest.dsh?.client?.platform, 'web')
  assert.equal(manifest.dsh?.client?.immediately, true)
  assert.deepEqual(manifest.dsh.client.inject, [
    '@deepseek-ai/dsh-client-connection',
    '@deepseek-ai/dsh-client-locale',
    '@deepseek-ai/dsh-client-ui-plugin-manager',
    '@deepseek-ai/dsh-client-ui-slots',
  ])
})

test('lib/paths.mjs: объявленный файл действительно используется в коде', async () => {
  const source = await readFile(join(ROOT, 'lib', 'paths.mjs'), 'utf8')
  assert.ok(source.includes("'data.json'"), 'в paths.mjs есть data.json')
  assert.ok(source.includes("'.dsh'"), 'каталог по умолчанию — ~/.dsh')
  assert.ok(source.includes("'dsh-calendar'"), 'подкаталог плагина — dsh-calendar')
  const storage = await readFile(join(ROOT, 'lib', 'storage.mjs'), 'utf8')
  assert.ok(storage.includes('dataFile()'), 'storage.mjs читает файл через dataFile()')
})
