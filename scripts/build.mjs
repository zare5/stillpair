import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import pkg from '../package.json' with { type: 'json' }

const asset = async name => (await readFile('web/' + name, 'utf8')).replaceAll('\r\n', '\n').trim()
const digest = (data, encoding = 'hex') => createHash('sha256').update(data).digest(encoding)

async function bundle(entry, options) {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    legalComments: 'none',
    ...options,
  })
  return result.outputFiles[0].text.trim()
}

const script = await bundle('web/app.mjs', { platform: 'browser', target: 'es2022', minify: true })
const cli = await bundle('src/cli.mjs', { platform: 'node', format: 'esm', target: 'node22' }) + '\n'
const styles = (await Promise.all(['style.css', 'results.css', 'mobile.css'].map(asset))).join('\n')
const mark = await asset('mark.svg')
const parts = {
  policy: [
    "default-src 'none'", "connect-src 'none'", "base-uri 'none'", "form-action 'none'",
    "object-src 'none'", "img-src data:",
    `script-src 'sha256-${digest(script, 'base64')}'`,
    `style-src 'sha256-${digest(styles, 'base64')}'`,
  ].join('; '),
  version: pkg.version,
  favicon: 'data:image/svg+xml;base64,' + Buffer.from(mark).toString('base64'),
  scene: await asset('scene.svg'),
  icons: await asset('icons.svg'),
  mark, styles, script,
}
const html = (await asset('index.html')).replace(/\{\{(.*?)\}\}/g, (_, key) => {
  if (key.startsWith('i ')) return `<svg class="icon" aria-hidden="true"><use href="#i-${key.slice(2)}"/></svg>`
  if (!Object.hasOwn(parts, key)) throw new Error('Unknown template key: ' + key)
  return parts[key]
}) + '\n'

await mkdir('dist/site', { recursive: true })
await writeFile('dist/site/index.html', html)
await writeFile('dist/stillpair.html', html)
await writeFile('dist/stillpair.mjs', cli, { mode: 0o755 })
const checksums = `${digest(html)}  stillpair.html\n${digest(cli)}  stillpair.mjs\n`
await writeFile('dist/SHA256SUMS', checksums)
console.log(checksums.trim())
