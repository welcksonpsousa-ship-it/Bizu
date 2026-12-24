// Bizu do Concurseiro X — parte complementar da apostila (adaptada do Bizu Delta X v7, 24/12/2026).
// Diferenças: questões de 4 ou 5 alternativas; origem da questão real vem de banca/ano/prova; vídeos com o crédito do canal.
// Junta ao final da apostila, sem mexer no conteúdo existente, o material do MESMO assunto
// que já está conferido no banco: mapa mental (desenhado), lei seca oficial, jurisprudência,
// doutrina cobrada, bateria de questões resolvidas, revisão rápida e vídeos complementares.
// Módulo puro (sem banco): recebe os dados e devolve o Markdown + os blocos especiais.
//
// v7 (PDF completo): nada é cortado por quantidade. Mudanças em relação à v6:
//   - o mapa mental não tem mais teto de 10 ramos / 8 itens por ramo (o desenho já pagina);
//   - a bateria traz TODAS as questões recebidas (a v6 recebia só 20);
//   - questão com figura/tabela (marcadores [[img:..]], [[tabela]], "[figura" ou "imagem a seguir")
//     não é desenhada: no lugar entra a linha "Questão N: contém figura/tabela — resolver no site",
//     com o mesmo número da sequência, para o PDF declarar o que falta em vez de omitir em silêncio;
//   - os destaques de texto do caderno ([[b]]..[[/b]] negrito, [[u]]..[[/u]] sublinhado) são
//     desenháveis: viram negrito no PDF (o sublinhado também sai em negrito) e a questão fica no PDF.
// O chamador (index.ts) marca q.so_site = true nas questões com figura/tabela; o módulo também
// confere sozinho (SO_SITE) para nunca imprimir marcador cru.

const LETRAS = 'ABCDE'
const limpa = (s) => String(s ?? '').replace(/\r/g, '').replace(/(\w)- \n?(\w)/g, '$1$2').trim()
// linha única, sem marcas de Markdown que quebrem a leitura
const umaLinha = (s) => limpa(s).replace(/\s*\n+\s*/g, ' ').replace(/\|/g, '\\|')
const semMd = (s) => umaLinha(s).replace(/\*\*/g, '').replace(/^#+\s*/, '')
// figura/tabela que o PDF não desenha (marcadores do site, midia/bizu-midia.js)
export const SO_SITE = /\[figura|\[tabela\]|imagem a seguir|\[\[img:|\[\[tabela\]\]/i
const questaoSoSite = (q) => q.so_site === true || SO_SITE.test([q.enunciado, ...(q.opcoes || []), q.comentario].map((x) => String(x ?? '')).join('\n'))
// destaques do caderno: [[b]]x[[/b]] e [[u]]x[[/u]] viram negrito; marcador solto é descartado
const destaques = (s) => String(s ?? '')
  .replace(/\[\[([bu])\]\]([\s\S]*?)\[\[\/\1\]\]/gi, (_, _t, t) => (t.trim() ? '**' + t.trim() + '**' : ''))
  .replace(/\[\[\/?[bu]\]\]/gi, '')

function duracao(iso) {
  const m = String(iso || '').match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/)
  if (!m) return ''
  const h = Number(m[1] || 0), mi = Number(m[2] || 0), s = Number(m[3] || 0)
  return h ? `${h}h${String(mi).padStart(2, '0')}` : `${mi}min${s ? String(s).padStart(2, '0') + 's' : ''}`
}

export function montarComplemento(dados) {
  const { lei = [], juris = [], doutrina = [], mapa = null, questoes = [], flashcards = [], videos = [], concurso } = dados
  const md = []
  const especiais = {}
  const partes = []

  md.push('# Estudo completo do assunto — material integrado')
  md.push('')
  md.push('Esta parte reúne, num só lugar, tudo o que o Bizu do Concurseiro X tem conferido sobre este assunto: o mapa mental, o texto oficial da lei, a jurisprudência atualizada, a doutrina que as bancas cobram, uma bateria de questões resolvidas e a revisão rápida. Use-a depois da leitura da apostila para fixar e treinar.')
  md.push('')

  const est = mapa && mapa.estrutura ? (typeof mapa.estrutura === 'string' ? JSON.parse(mapa.estrutura) : mapa.estrutura) : null
  let ramosMapa = []
  if (est && Array.isArray(est.ramos)) ramosMapa = est.ramos.map((r) => ({ titulo: r.titulo, itens: r.itens || [] }))
  else if (est && Array.isArray(est.nodes)) ramosMapa = est.nodes.map((n) => ({ titulo: n.label, itens: (n.children || []).map((c) => c.explicacao ? `${c.label}: ${c.explicacao}` : c.label) }))
  if (ramosMapa.length) {
    md.push('## Mapa mental do assunto')
    md.push('')
    md.push('{{BIZU_MAPA}}')
    md.push('')
    especiais.mapa = {
      t: 'mapa',
      raiz: semMd(est.no_central || est.titulo || String(mapa.titulo || '').replace(/^Mapa Mental\s*[—-]\s*/i, '')),
      ramos: ramosMapa.map((r) => ({ titulo: semMd(r.titulo), itens: (r.itens || []).map(semMd).filter(Boolean) }))
    }
    partes.push('mapa mental')
  }

  if (lei.length) {
    md.push('## Lei seca do assunto — texto oficial')
    md.push('')
    md.push('Dispositivos conferidos na fonte oficial (Planalto/ALESP). Leia o texto exato: a banca troca uma palavra e muda a resposta.')
    md.push('')
    for (const a of lei) {
      const ref = [umaLinha(a.artigo) || 'Dispositivo', umaLinha(a.lei)].filter(Boolean).join(' — ')
      md.push(`**${ref.startsWith('Art') || ref.startsWith('art') ? ref : 'Art. ' + ref}**`)
      md.push('')
      for (const l of limpa(a.texto_oficial).split(/\n+/).filter((x) => x.trim())) md.push('> ' + l.trim())
      md.push('')
      if (a.observacao) { md.push('Observação: ' + umaLinha(a.observacao)); md.push('') }
    }
    partes.push(lei.length + ' dispositivos de lei')
  }

  if (juris.length) {
    md.push('## Jurisprudência atualizada do assunto')
    md.push('')
    for (const j of juris) {
      const tit = [umaLinha(j.tribunal), umaLinha([j.tipo, j.referencia].filter(Boolean).join(' '))].filter(Boolean).join(' — ')
      md.push(`**${tit}** — ${umaLinha(j.enunciado)}`)
      md.push('')
      if (j.url_fonte) { md.push('Fonte oficial: ' + j.url_fonte); md.push('') }
    }
    partes.push(juris.length + ' julgados e súmulas')
  }

  if (doutrina.length) {
    md.push('## Doutrina cobrada no assunto')
    md.push('')
    md.push('Posições dos autores e enunciados que as bancas costumam cobrar.')
    md.push('')
    for (const d of doutrina) {
      const org = umaLinha(d.orgao), ref = umaLinha(d.referencia)
      const quem = org && ref && ref.toLowerCase().startsWith(org.toLowerCase()) ? ref : [org, ref].filter(Boolean).join(' — ')
      md.push('> [!DOUTRINA]')
      md.push(`> **${quem || 'Doutrina'}**`)
      md.push('>')
      for (const l of limpa(d.texto).split(/\n+/).filter((x) => x.trim())) { md.push('> ' + l.trim()); md.push('>') }
      if (d.comentario) for (const l of limpa(d.comentario).split(/\n+/).filter((x) => x.trim())) { md.push('> ' + l.trim()); md.push('>') }
      if (d.url_fonte) md.push('> Fonte: ' + d.url_fonte)
      md.push('')
    }
    partes.push(doutrina.length + ' fichas de doutrina')
  }

  if (questoes.length) {
    const soSite = questoes.filter(questaoSoSite).length
    md.push('## Bateria de questões resolvidas')
    md.push('')
    md.push('Questões no padrão da banca, com gabarito e comentário. Tente responder antes de ler o gabarito. As questões sem indicação de origem são autorais, no estilo da banca; as que trazem banca, ano e prova são de provas reais.')
    md.push('')
    if (soSite) {
      md.push(`${soSite === 1 ? 'Uma questão desta bateria contém' : soSite + ' questões desta bateria contêm'} figura ou tabela que o PDF não reproduz: ${soSite === 1 ? 'ela aparece' : 'elas aparecem'} numerada${soSite === 1 ? '' : 's'} abaixo e deve${soSite === 1 ? '' : 'm'} ser resolvida${soSite === 1 ? '' : 's'} no site.`)
      md.push('')
    }
    questoes.forEach((q, i) => {
      if (questaoSoSite(q)) { md.push(`**Questão ${i + 1}:** contém figura/tabela — resolver no site`); md.push(''); return }
      const orig = /QUEST[ÃA]O REAL/i.test(q.origem_questao || '') ? umaLinha(q.origem_questao).replace(/^QUEST[ÃA]O REAL\s*[–—-]\s*/i, '').replace(/\s*\(gabarito oficial conferido\)/i, '') : ''
      const paras = limpa(destaques(q.enunciado)).split(/\n{2,}/).map((p) => p.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean)
      md.push(`**Questão ${i + 1}**${orig ? ' (' + orig + ')' : ''} ${paras.shift() || ''}`)
      md.push('')
      for (const p of paras) { md.push(p); md.push('') }
      ;(q.opcoes || []).forEach((o, k) => md.push(`${LETRAS[k]}) ${umaLinha(destaques(o))}`))
      md.push('')
      md.push(`Gabarito: ${LETRAS[q.gabarito]}`)
      md.push('')
      if (q.comentario) { for (const l of limpa(destaques(q.comentario)).split(/\n+/).filter((x) => x.trim())) { md.push(l.trim()); md.push('') } }
      if (q.fundamento_legal) { md.push('Fundamento: ' + umaLinha(q.fundamento_legal)); md.push('') }
    })
    partes.push(questoes.length - soSite + ' questões resolvidas' + (soSite ? ' + ' + soSite + ' só no site (figura/tabela)' : ''))
  }

  if (flashcards.length) {
    md.push('## Revisão rápida — perguntas e respostas')
    md.push('')
    md.push('| Pergunta | Resposta |')
    md.push('|---|---|')
    for (const f of flashcards) md.push(`| ${umaLinha(f.pergunta)} | ${umaLinha(f.resposta)} |`)
    md.push('')
    partes.push(flashcards.length + ' perguntas de revisão')
  }

  if (videos.length) {
    md.push('## Vídeos complementares')
    md.push('')
    md.push('Se algum ponto não ficou claro na leitura, estes vídeos curtos e selecionados explicam direto ao ponto. Clique para abrir.')
    md.push('')
    md.push('{{BIZU_VIDEOS}}')
    md.push('')
    especiais.videos = { t: 'links', itens: videos.map((v) => ({ rot: semMd(v.titulo), sub: [v.canal ? 'Canal: ' + v.canal : '', duracao(v.duracao)].filter(Boolean).join(' · '), url: 'https://youtu.be/' + v.video_id, nota: v.origem === 'proprio' ? 'Aula do Bizu do Concurseiro X' : (v.justificativa ? semMd(v.justificativa) : 'Fonte: YouTube · canal de terceiros escolhido pela curadoria do Bizu (direitos dos autores)') })) }
    partes.push(videos.length + ' vídeo(s)')
  }

  return { markdown: md.join('\n'), especiais, partes, concurso }
}

// Troca os marcadores {{BIZU_MAPA}} e {{BIZU_VIDEOS}} pelos blocos especiais na árvore já lida
export function aplicarEspeciais(arvore, especiais, E) {
  const troca = (bl) => (bl || []).map((b) => {
    if (b && b.t === 'p') {
      const t = E.textoInl(b.inl).trim()
      if (t === '{{BIZU_MAPA}}' && especiais.mapa) return especiais.mapa
      if (t === '{{BIZU_VIDEOS}}' && especiais.videos) return especiais.videos
    }
    if (b && Array.isArray(b.blocos)) b.blocos = troca(b.blocos)
    return b
  })
  arvore.preambulo = troca(arvore.preambulo)
  for (const s of arvore.secoes || []) s.blocos = troca(s.blocos)
  return arvore
}
