import assert from 'node:assert/strict'
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { findPackageJSON } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

test('vendored Tabbit entries share the DSH dependencies nested under the sibling host', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-tabbit-vendored-'))
  t.after(() => rm(root, { recursive: true, force: true }))

  // 模拟预装布局，插件和宿主是同级，依赖只放在宿主里面。
  const modules = join(root, 'versions', 'current', 'node_modules')
  const plugin = join(modules, 'dsh-tabbit')
  const host = join(modules, '@deepseek-ai', 'dsh')
  await mkdir(plugin, { recursive: true })
  await mkdir(join(host, 'node_modules', '@deepseek-ai'), { recursive: true })
  await writeFile(join(host, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh' }))
  await cp(new URL('../lib', import.meta.url), join(plugin, 'lib'), { recursive: true })
  await cp(new URL('../package.json', import.meta.url), join(plugin, 'package.json'))

  const dependencies = [
    '@deepseek-ai/schemastery',
    '@deepseek-ai/dsh-tools',
    '@deepseek-ai/dsh-web',
    '@deepseek-ai/dsh-llm',
    'yaml',
  ]
  for (const name of dependencies) {
    const manifest = findPackageJSON(name, import.meta.url)
    assert.ok(manifest, name)
    await symlink(dirname(manifest), join(host, 'node_modules', name), 'junction')
  }

  const { exports } = JSON.parse(await readFile(join(plugin, 'package.json'), 'utf8'))
  for (const entry of ['.', './permissions', './tool-browser', './web-config', './web-fetch', './mentions', './installer']) {
    const url = pathToFileURL(join(plugin, exports[entry]))
    assert.equal(typeof (await import(url.href)).apply, 'function', entry)
  }

  const { importHostDependency } = await import(pathToFileURL(join(plugin, 'lib', 'host-dependencies.js')).href)
  const schema = await import('@deepseek-ai/schemastery')
  assert.equal(await importHostDependency('@deepseek-ai/schemastery'), schema)
  const { readHostVersion } = await import(pathToFileURL(join(plugin, 'lib', 'host-version.js')).href)
  const toolsManifest = findPackageJSON('@deepseek-ai/dsh-tools', import.meta.url)
  assert.equal(readHostVersion(), JSON.parse(await readFile(toolsManifest, 'utf8')).version)
})
