// Teste local do PDF da apostila (mesmos módulos da função cx-apostila-pdf).
// Uso: node scripts/test-apostila-pdf.mjs <dados.json> <pasta-saida> <pasta-fontes>
//   dados.json: [{ assunto:{id,nome,disc,curso}, pdf:'/apostilas/x.pdf', mats:[], qs:[], vid:[] }] (exportado do banco)
//   pasta-fontes: arquivos .ttf com os nomes de FONTES (SourceSans3-400.ttf, ...)
// Precisa de pdf-lib@1.17.1 e @pdf-lib/fontkit@1.1.1 instalados (NODE_PATH).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const require = createRequire(import.meta.url)
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const fn = path.join(raiz, 'supabase/functions/cx-apostila-pdf')
const { PDFDocument, rgb, PDFName, PDFHexString } = require('pdf-lib')
const fontkit = require('@pdf-lib/fontkit')
const E = require(path.join(raiz, 'editorial.js')) // o mesmo leitor do site
const { montarPDF, FONTES } = await import(path.join(fn, 'pdf-apostila-cx.mjs'))
const { aplicarEspeciais } = await import(path.join(fn, 'complemento-cx.mjs'))
const { soApostila, prepararComplemento, complementoMarkdown, LIMITE_ITENS_TUDO } = await import(path.join(fn, 'montar.mjs'))

const [dadosArq, saida, pastaFontes] = process.argv.slice(2)
const fontes = Object.fromEntries(Object.entries(FONTES).map(([k, f]) => [k, readFileSync(path.join(pastaFontes, f.arq))]))
mkdirSync(saida, { recursive: true })
let falhas = 0
for (const d of JSON.parse(readFileSync(dadosArq, 'utf8'))) {
  const web = JSON.parse(readFileSync(path.join(raiz, d.pdf.replace(/^\/apostilas\//, 'apostilas/web/').replace(/\.pdf$/, '.json')), 'utf8'))
  const prep = prepararComplemento({ mats: d.mats || [], qs: d.qs || [], vid: d.vid || [], curso: d.assunto.curso })
  for (const parte of prep.itens > LIMITE_ITENS_TUDO ? ['apostila', 'complemento'] : [null]) {
    const t0 = performance.now()
    let md = parte === 'complemento' ? '' : soApostila(web.md)
    let especiais = {}
    if (parte !== 'apostila') { const c = complementoMarkdown(prep); md += (md ? '\n\n' : '') + c.markdown; especiais = c.especiais }
    const arvore = aplicarEspeciais(E.ler(md), especiais, E)
    const titulo = parte === 'complemento' ? 'Estudo completo — ' + d.assunto.nome : web.titulo
    const out = await montarPDF({ PDFDocument, rgb, PDFName, PDFHexString, fontkit, E, fontes, arvore,
      apostila: { concurso: d.assunto.curso, materia: web.materia || d.assunto.disc, tema: d.assunto.nome, titulo } })
    const nome = path.basename(d.pdf, '.pdf') + (parte ? '-' + parte : '') + '.pdf'
    writeFileSync(path.join(saida, nome), out.bytes)
    // conferências: todos os vídeos viram cartão clicável; nenhum marcador cru; nenhuma questão perdida
    const links = (out.texto.match(/https:\/\/youtu\.be\/[\w-]{11}/g) || []).length
    const esperado = parte === 'apostila' ? 0 : prep.videos.length
    const cru = /\{\{BIZU_(MAPA|VIDEOS)\}\}/.test(out.texto)
    const ok = links === esperado && !cru && (out.descartados || []).length === 0
    if (!ok) falhas++
    console.log(`${ok ? 'OK ' : 'ERRO'} ${nome}: ${out.paginas} páginas, ${prep.questoes.length} questões, ${links}/${esperado} vídeos, ${Math.round(performance.now() - t0)} ms${cru ? ', marcador cru!' : ''}${(out.descartados || []).length ? ', descartados: ' + out.descartados.length : ''}`)
  }
}
process.exit(falhas ? 1 : 0)
