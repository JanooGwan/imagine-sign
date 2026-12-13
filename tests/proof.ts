import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import type { Vector } from '@inky/shared/types'
import { create } from 'fontkit'
import { design } from '../web/src/ink/design'
import { script, type FaceSet } from '../web/src/ink/script'

const read = (file: string) => readFileSync(new URL('../web/public/fonts/' + file, import.meta.url))
const manifest = JSON.parse(read('manifest.json').toString())
type Asset = { file: string }
export const faces = manifest.map(({ korean, latin }: { korean: Asset; latin: Asset }) => ({
  korean: create(read(korean.file)), latin: create(read(latin.file)),
})) as FaceSet

function preview({ d, box }: Vector) {
  return `<svg viewBox="${box.join(' ')}">${d.map(path => `<path d="${path}"/>`).join('')}</svg>`
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const names = [
    '김', '김하늘', '박봄', '한여름', '최가을', 'A', 'Luna Kim', "O'Neil",
    'Anne-Marie', '김 Min', 'A'.repeat(24), '힣W'.repeat(12),
  ]
  const rows = names.map(name => {
    const base = script(name, faces)
    return [...base, ...design(base)].map(preview).join('')
  })
  writeFileSync('/tmp/inky-proof.html', `<!doctype html><meta charset=utf-8><style>
    body{margin:0;background:#fff9ef;display:grid;grid-template-columns:repeat(6,1fr)}
    svg{width:100%;height:125px;border-bottom:1px solid #ecdcca}
    svg:nth-of-type(6n+4),svg:nth-of-type(6n+5),svg:nth-of-type(6n){background:#f8efdf}
    b{grid-column:span 3;text-align:center;padding:10px}
    </style><b>Script</b><b>Design</b>${rows.join('')}`)
}
