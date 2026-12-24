// Bizu do Concurseiro X — PDF da apostila gerado na hora (Edge Function cx-apostila-pdf).
// Mesmo gerador do Bizu Delta X (gerar-apostila-pdf v14), adaptado ao banco do Concurseiro X:
//   - apostila: o Markdown publicado no site (apostilas/web/<arquivo>.json), só a parte da apostila;
//   - parte complementar montada AO VIVO do banco, só com o que está publicado do MESMO assunto:
//     mapa mental, lei seca, jurisprudência, TODAS as questões publicadas, revisão rápida (flashcards)
//     e TODOS os vídeos publicados (cartões clicáveis "ASSISTIR" que abrem o YouTube).
// Parâmetros:
//   ?assunto_id=<uuid>                  PDF completo (apostila + parte complementar)
//   &parte=apostila | parte=complemento só uma das partes
// Assunto grande demais para um PDF só (mais de LIMITE_ITENS_TUDO itens) devolve 409 com as duas URLs,
// para não estourar o limite de CPU da Edge Function (mesma regra do Delta).
// Só aluno com sessão e acesso ativo (cookies cx_session/cx_refresh, os mesmos da cx-api), e só do curso do plano.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { PDFDocument, rgb, PDFName, PDFHexString } from 'npm:pdf-lib@1.17.1'
import * as fontkitMod from 'npm:@pdf-lib/fontkit@1.1.1'
// @ts-ignore módulo JS puro
import { montarPDF, FONTES, GOOGLE_CSS } from './pdf-apostila-cx.mjs'
// @ts-ignore módulo JS puro
import { aplicarEspeciais } from './complemento-cx.mjs'
// @ts-ignore módulo JS puro
import { soApostila, prepararComplemento, complementoMarkdown, LIMITE_ITENS_TUDO } from './montar.mjs'
// deno-lint-ignore no-explicit-any
const fontkit = (fontkitMod as any).default ?? fontkitMod
// O leitor editorial é o MESMO arquivo do site (editorial.js, público): baixado na primeira chamada.
// Assim o PDF e o leitor do site montam a apostila exatamente do mesmo jeito.
// deno-lint-ignore no-explicit-any
let E: any = null
let carregandoE: Promise<void> | null = null
function carregarEditorial() {
  if (!carregandoE) {
    carregandoE = (async () => {
      const r = await fetch(SITE + '/editorial.js', { headers: { 'cache-control': 'no-cache' } })
      if (!r.ok) throw new Error('leitor editorial indisponível (' + r.status + ')')
      new Function(await r.text())()
      // deno-lint-ignore no-explicit-any
      E = (globalThis as any).BizuEditorial
      if (!E || typeof E.ler !== 'function') throw new Error('leitor editorial não carregou')
    })().catch((e) => { carregandoE = null; throw e })
  }
  return carregandoE
}

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const sb = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { autoRefreshToken: false, persistSession: false } })
// Site de onde vem o texto da apostila (o mesmo arquivo que o leitor do site mostra).
const SITE = Deno.env.get('CX_SITE_URL') ?? 'https://bizudoconcurseirox.com.br'
const BUCKET = 'cx-pdf' // privado: cópia das fontes
const C_ACCESS = 'cx_session', C_REFRESH = 'cx_refresh'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// ------------------------------------------------------------------ sessão e acesso (as mesmas regras da cx-api)
function lerCookie(req: Request, nome: string) {
  const raw = req.headers.get('cookie'); if (!raw) return null
  for (const p of raw.split(';')) { const [k, ...v] = p.trim().split('='); if (k === nome) return decodeURIComponent(v.join('=')) }
  return null
}
function cookie(nome: string, val: string, maxAge: number) {
  return `${nome}=${encodeURIComponent(val)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`
}
// deno-lint-ignore no-explicit-any
async function usuario(req: Request, novosCookies: string[]): Promise<any | null> {
  const t = lerCookie(req, C_ACCESS)
  if (t) { const { data } = await sb.auth.getUser(t); if (data?.user) return data.user }
  const r = lerCookie(req, C_REFRESH)
  if (!r) return null
  const an = createClient(SUPABASE_URL, ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } })
  const { data, error } = await an.auth.refreshSession({ refresh_token: r })
  if (error || !data.session || !data.user) return null
  novosCookies.push(cookie(C_ACCESS, data.session.access_token, 60 * 60 * 24 * 30), cookie(C_REFRESH, data.session.refresh_token, 60 * 60 * 24 * 30))
  return data.user
}
async function acesso(uid: string): Promise<{ ok: boolean; cursos: string[] | null; msg?: string }> {
  const { data: papel } = await sb.from('cx_papeis').select('papel').eq('user_id', uid).maybeSingle()
  if (papel?.papel === 'admin') return { ok: true, cursos: null }
  const { data } = await sb.from('cx_acessos').select('situacao, expira_em, cursos').eq('user_id', uid).maybeSingle()
  if (!data) return { ok: false, cursos: null, msg: 'Este e-mail não tem acesso liberado ao Bizu do Concurseiro X.' }
  const vencido = data.expira_em ? Date.parse(data.expira_em) < Date.now() : false
  if (data.situacao === 'suspenso' || vencido) return { ok: false, cursos: null, msg: vencido ? 'Seu acesso ao Bizu do Concurseiro X terminou. Procure o administrador para renovar.' : 'Seu acesso está suspenso.' }
  return { ok: true, cursos: Array.isArray(data.cursos) && data.cursos.length ? data.cursos : null }
}

// ------------------------------------------------------------------ respostas
const JSONH = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
function erro(status: number, message: string, extra: Record<string, unknown> = {}, ck: string[] = []) {
  const h = new Headers(JSONH); ck.forEach((c) => h.append('set-cookie', c))
  return new Response(JSON.stringify({ error: true, message, ...extra }), { status, headers: h })
}
function nomeArquivo(s: string) {
  return 'Bizu_' + String(s || 'material').normalize('NFD').replace(/[^\x00-\x7F]/g, '').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 80)
}
function respostaPdf(bytes: Uint8Array, nome: string, ck: string[], baixar: boolean) {
  const h = new Headers({ 'Content-Type': 'application/pdf', 'Content-Disposition': `${baixar ? 'attachment' : 'inline'}; filename="${nome}.pdf"`, 'Cache-Control': 'private, max-age=300' })
  ck.forEach((c) => h.append('set-cookie', c))
  return new Response(bytes as unknown as BodyInit, { headers: h })
}

// ------------------------------------------------------------------ fontes
// 1º cópia guardada no storage (bucket privado cx-pdf/_fontes); 2º Google Fonts / jsDelivr, e a cópia é guardada.
let cacheFontes: Record<string, Uint8Array> | null = null
async function baixar(url: string, ua = false): Promise<Uint8Array | null> {
  try {
    const r = await fetch(url, ua ? { headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) Chrome/120' } } : undefined)
    if (!r.ok) return null
    return new Uint8Array(await r.arrayBuffer())
  } catch { return null }
}
async function carregarFontes(): Promise<Record<string, Uint8Array>> {
  if (cacheFontes) return cacheFontes
  const out: Record<string, Uint8Array> = {}
  // deno-lint-ignore no-explicit-any
  await Promise.all(Object.entries(FONTES).map(async ([k, f]: [string, any]) => {
    try {
      const { data } = await sb.storage.from(BUCKET).download('_fontes/' + f.arq)
      if (data) { const b = new Uint8Array(await data.arrayBuffer()); if (b.length > 1000) out[k] = b }
    } catch { /* tenta a origem abaixo */ }
  }))
  const faltam = Object.keys(FONTES).filter((k) => !out[k])
  if (faltam.length) {
    try { await sb.storage.createBucket(BUCKET, { public: false }) } catch { /* já existe */ }
    let css = ''
    // deno-lint-ignore no-explicit-any
    if (faltam.some((k) => (FONTES as any)[k].google)) { const c = await baixar(GOOGLE_CSS, true); css = c ? new TextDecoder().decode(c) : '' }
    const faces: { fam: string; estilo: string; peso: number; url: string }[] = []
    for (const m of css.matchAll(/font-family: '([^']+)';\s*font-style: (\w+);\s*font-weight: (\d+);[\s\S]*?url\((.*?)\)/g)) faces.push({ fam: m[1], estilo: m[2], peso: Number(m[3]), url: m[4] })
    await Promise.all(faltam.map(async (k) => {
      // deno-lint-ignore no-explicit-any
      const f = (FONTES as any)[k]
      let url = f.url
      if (f.google) url = faces.find((x) => x.fam === f.google[0] && x.estilo === f.google[1] && x.peso === f.google[2])?.url
      if (!url) return
      const b = await baixar(url); if (!b) return
      out[k] = b
      try { await sb.storage.from(BUCKET).upload('_fontes/' + f.arq, b, { contentType: 'font/ttf', upsert: true }) } catch { /* cache opcional */ }
    }))
  }
  const ainda = Object.keys(FONTES).filter((k) => !out[k])
  if (ainda.length) throw new Error('fontes indisponíveis: ' + ainda.join(', '))
  cacheFontes = out
  return out
}

// ------------------------------------------------------------------ consulta paginada (nunca corta em silêncio)
const PAGINA = 500, TETO_LINHAS = 20000
// deno-lint-ignore no-explicit-any
async function todas(nome: string, consulta: () => any): Promise<any[]> {
  // deno-lint-ignore no-explicit-any
  const out: any[] = []
  for (let de = 0; de < TETO_LINHAS; de += PAGINA) {
    const { data, error } = await consulta().range(de, de + PAGINA - 1)
    if (error) throw new Error('consulta ' + nome + ' falhou: ' + error.message)
    const lote = data ?? []; out.push(...lote)
    if (lote.length < PAGINA) return out
  }
  throw new Error('consulta ' + nome + ' passou de ' + TETO_LINHAS + ' linhas')
}

// ------------------------------------------------------------------ PDF do assunto
async function apostila(url0: URL, cursosPlano: string[] | null, ck: string[], cookieAluno: string) {
  const assuntoId = url0.searchParams.get('assunto_id') ?? ''
  if (!UUID.test(assuntoId)) return erro(400, 'Assunto inválido.')
  const parte = url0.searchParams.get('parte') // null (tudo) | 'apostila' | 'complemento'
  if (parte !== null && parte !== 'apostila' && parte !== 'complemento') return erro(400, 'parte inválida (use apostila ou complemento)')
  const baixarArq = url0.searchParams.get('baixar') === '1'

  const { data: as } = await sb.from('cx_assuntos').select('id, nome, cx_disciplinas!inner(nome, curso_id)').eq('id', assuntoId).maybeSingle()
  if (!as) return erro(404, 'Assunto não encontrado.')
  // deno-lint-ignore no-explicit-any
  const disc = (as as any).cx_disciplinas
  const curso = String(disc.curso_id)
  if (cursosPlano && !cursosPlano.includes(curso)) return erro(403, 'Seu plano não inclui este curso.', {}, ck)

  // arquivo da apostila: material PDF publicado do assunto (ou o registro de cx_apostilas)
  const [{ data: mat }, { data: ap }] = await Promise.all([
    sb.from('cx_materiais').select('url, titulo').eq('assunto_id', assuntoId).eq('tipo', 'pdf').eq('publicado', true).order('criado_em', { ascending: false }).limit(1).maybeSingle(),
    sb.from('cx_apostilas').select('arquivo, status, versao').eq('assunto_id', assuntoId).maybeSingle(),
  ])
  const arquivo = String(mat?.url || ap?.arquivo || '')
  if (!/^\/apostilas\/[\w.-]+\.pdf$/.test(arquivo)) return erro(404, 'Este assunto ainda não tem apostila publicada.', {}, ck)
  let md = ''
  let meta: { titulo?: string; materia?: string; versao?: string } = {}
  if (parte !== 'complemento') {
    // /apostilas/* é protegido no site (middleware: só aluno logado): o pedido leva a sessão do próprio aluno
    const r = await fetch(SITE + arquivo.replace(/^\/apostilas\//, '/apostilas/web/').replace(/\.pdf$/, '.json'), { headers: { cookie: cookieAluno } })
    if (!r.ok) return erro(503, 'Não foi possível ler o texto da apostila agora. Tente de novo em instantes.', {}, ck)
    const j = await r.json()
    meta = { titulo: j.titulo, materia: j.materia, versao: j.versao }
    md = soApostila(j.md) // a parte complementar antiga (fixa) sai; entra a do banco, ao vivo
  }

  let especiais = {}
  if (parte !== 'apostila') {
    try {
      const k = assuntoId
      const [mats, qs, vid] = await Promise.all([
        todas('materiais', () => sb.from('cx_materiais').select('id, tipo, titulo, conteudo, fonte_oficial').eq('assunto_id', k).eq('publicado', true).in('tipo', ['mapa_mental', 'lei_seca', 'jurisprudencia', 'flashcard']).order('criado_em').order('id')),
        todas('questões', () => sb.from('cx_questoes').select('id, enunciado, opcoes, gabarito, comentario, tipo, banca, banca_ref, ano, concurso, orgao').eq('assunto_id', k).eq('publicado', true).eq('status', 'publicada').order('id')),
        todas('vídeos', () => sb.from('cx_videos').select('id, titulo, canal, video_id, origem, ordem').eq('assunto_id', k).eq('publicado', true).eq('status', 'ok').not('video_id', 'is', null).order('ordem').order('id')),
      ])
      const prep = prepararComplemento({ mats, qs, vid, curso })
      if (prep.malformadas.length) console.warn('questões malformadas fora do PDF:', prep.malformadas.join(','))
      const itens = prep.itens
      if (parte === null && itens > LIMITE_ITENS_TUDO) {
        const base = '/apostila-pdf?assunto_id=' + assuntoId
        return erro(409, 'Este assunto é grande demais para um PDF só. Baixe em duas partes.', { codigo: 'assunto_grande', itens, limite: LIMITE_ITENS_TUDO, partes: { apostila: base + '&parte=apostila', complemento: base + '&parte=complemento' } }, ck)
      }
      const comp = complementoMarkdown(prep)
      if (parte === 'complemento' && !comp.partes.length) return erro(404, 'Nada publicado para a parte complementar deste assunto.', {}, ck)
      md += (md ? '\n\n' : '') + comp.markdown
      especiais = comp.especiais
    } catch (e) {
      console.error('complemento falhou:', (e as Error).message)
      return erro(503, 'Não foi possível reunir o material completo do assunto agora. Tente de novo em instantes.', {}, ck)
    }
  }

  const arvore = aplicarEspeciais(E.ler(md), especiais, E)
  const titulo = parte === 'complemento' ? 'Estudo completo — ' + String(as.nome) : String(meta.titulo || as.nome)
  const fontes = await carregarFontes()
  const out = await montarPDF({ PDFDocument, rgb, PDFName, PDFHexString, fontkit, E, fontes, arvore,
    apostila: { concurso: curso, materia: meta.materia || disc.nome, tema: as.nome, titulo } })
  return respostaPdf(out.bytes, nomeArquivo(titulo), ck, baixarArq)
}

// ================================================================= servidor
Deno.serve(async (req) => {
  const url = new URL(req.url)
  const ck: string[] = []
  try {
    if (req.method !== 'GET') return erro(405, 'Use GET.')
    await carregarEditorial()
    const u = await usuario(req, ck)
    if (!u) return erro(401, 'Entre na plataforma para baixar o PDF.')
    const a = await acesso(u.id)
    if (!a.ok) return erro(403, a.msg || 'Sem acesso.', { codigo: 'acesso_expirado' }, ck)
    // sessão renovada agora vale também para o pedido do texto da apostila ao site
    const novos = ck.map((c) => c.split(';')[0]).join('; ')
    return await apostila(url, a.cursos, ck, [novos, req.headers.get('cookie') ?? ''].filter(Boolean).join('; '))
  } catch (e) {
    console.error('erro ao gerar PDF:', e)
    return erro(500, 'Erro ao gerar o PDF: ' + (e as Error).message, {}, ck)
  }
})
