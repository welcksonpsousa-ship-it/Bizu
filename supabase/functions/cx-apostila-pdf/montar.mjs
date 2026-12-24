// Bizu do Concurseiro X — junta a apostila e a parte complementar do assunto (módulo puro, sem banco).
// Usado pela função cx-apostila-pdf (Deno) e pelo teste local (Node, scripts/test-apostila-pdf.mjs).
import { montarComplemento } from './complemento-cx.mjs'

// Começo da parte complementar antiga (fixa) que ainda está no texto do site: sai daqui, entra a do banco, ao vivo.
export const MARCA_COMPLEMENTO = /\n#\s+Estudo completo do assunto/
// Questão com figura/tabela que o PDF não desenha (marcadores do site)
const FIGURA = /\[figura|\[tabela\]|imagem a seguir|\[\[img:|\[\[tabela\]\]/i
export const LIMITE_ITENS_TUDO = 150

export function soApostila(md) {
  const s = String(md || '')
  const corte = s.search(MARCA_COMPLEMENTO)
  return corte >= 0 ? s.slice(0, corte).trimEnd() : s
}

function mapaDe(m) {
  const c = (m && m.conteudo) || {}
  const ramos = (c.ramos || []).map((r) => ({
    titulo: r.label ?? r.titulo ?? '',
    itens: (r.filhos ?? r.itens ?? []).map((f) => (typeof f === 'string' ? f : (f && (f.label ?? f.titulo)) || '')).filter(Boolean)
  })).filter((r) => r.titulo)
  if (!ramos.length) return null
  return { titulo: m.titulo, estrutura: { no_central: c.no_central || String(m.titulo || '').replace(/^Mapa mental\s*[—-]\s*/i, ''), ramos } }
}
function origemReal(q) {
  if (q.tipo !== 'real') return ''
  // o nome da prova costuma já trazer banca e ano ("GCM Conchas/SP — Avança SP — 2023"): não repete
  const prova = String(q.concurso || q.orgao || '').trim()
  const banca = String(q.banca_ref || q.banca || '').trim(), ano = q.ano ? String(q.ano) : ''
  const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const partes = [banca && !norm(prova).includes(norm(banca)) ? banca : '', prova, ano && !prova.includes(ano) ? ano : ''].filter(Boolean)
  return partes.length ? 'QUESTÃO REAL – ' + partes.join(' · ') : 'QUESTÃO REAL'
}
const formada = (q) => Array.isArray(q.opcoes) && (q.opcoes.length === 4 || q.opcoes.length === 5) &&
  Number.isInteger(q.gabarito) && q.gabarito >= 0 && q.gabarito < q.opcoes.length
// reais da VUNESP, depois outras reais, depois autorais
const peso = (q) => (q.tipo === 'real' ? (/VUNESP/i.test(String(q.banca_ref || q.banca || '')) ? 0 : 1) : 2)
const hashN = (id) => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 1000 }

// mats: cx_materiais publicados do assunto (mapa_mental, lei_seca, jurisprudencia, flashcard)
// qs: cx_questoes publicadas; vid: cx_videos publicados e verificados
/** @param {{ mats?: any[], qs?: any[], vid?: any[], curso?: string }} dados */
export function prepararComplemento({ mats = [], qs = [], vid = [], curso }) {
  const lei = mats.filter((m) => m.tipo === 'lei_seca').map((m) => ({
    lei: m.conteudo?.lei, artigo: m.conteudo?.artigo, texto_oficial: m.conteudo?.texto || '', observacao: m.conteudo?.observacao, url_fonte: m.fonte_oficial
  }))
  const juris = mats.filter((m) => m.tipo === 'jurisprudencia').map((m) => ({
    tribunal: m.conteudo?.tribunal, tipo: '', referencia: m.conteudo?.referencia || String(m.titulo || '').replace(/^\S+\s*[—-]\s*/, ''),
    enunciado: m.conteudo?.enunciado || '', url_fonte: m.fonte_oficial
  }))
  const flashcards = mats.filter((m) => m.tipo === 'flashcard')
    .map((m) => ({ pergunta: m.conteudo?.pergunta || m.titulo, resposta: m.conteudo?.resposta || '' }))
    .filter((f) => f.pergunta && f.resposta)
  const mapa = mapaDe(mats.find((m) => m.tipo === 'mapa_mental'))
  const malformadas = qs.filter((q) => !formada(q)).map((q) => q.id)
  const questoes = qs.filter(formada)
    .map((q) => ({ ...q, origem_questao: origemReal(q), fundamento_legal: null,
      so_site: FIGURA.test([q.enunciado, ...(q.opcoes || []), q.comentario].map((x) => String(x ?? '')).join('\n')) }))
    .sort((a, b) => peso(a) - peso(b) || hashN(a.id) - hashN(b.id) || String(a.id).localeCompare(String(b.id)))
  const videos = vid.filter((v) => /^[A-Za-z0-9_-]{11}$/.test(String(v.video_id || '')))
  return { lei, juris, flashcards, mapa, questoes, videos, malformadas, itens: lei.length + juris.length + questoes.length, curso }
}

export function complementoMarkdown(p) {
  return montarComplemento({ lei: p.lei, juris: p.juris, doutrina: [], mapa: p.mapa, questoes: p.questoes, flashcards: p.flashcards, videos: p.videos, concurso: p.curso })
}
