// Bizu do Concurseiro X — desenho PDF do padrão editorial (adaptado do gerador do Bizu Delta X v8, 24/12/2026).
// Recebe a árvore montada por BizuEditorial.ler() — a mesma que o site usa — e
// desenha a apostila: capa, sumário clicável, marcadores de navegação,
// cabeçalho e rodapé, e os componentes (Bizu, Atenção, Pegadinha, Lei Seca,
// Jurisprudência, Questão, Revisão...). Sem dependência de ambiente: o Deno
// (função no servidor) e o Node (testes) injetam pdf-lib, fontkit e as fontes.

const W = 595.28, H = 841.89
const MARGEM = 54
const LARG = W - 2 * MARGEM
const TOPO = H - 70
const BASE = 62

function hex(rgb, h) {
  const n = parseInt(h.slice(1), 16)
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

// Sem ligaduras nem ajustes contextuais: em português não mudam o texto, e o
// "shaping" a cada trecho estourava o limite de processamento da função.
// Com isso, cada caractere vira exatamente um glifo (a largura medida é a desenhada).
const SEM_RECURSOS = { ccmp: false, locl: false, rlig: false, mark: false, mkmk: false, calt: false, clig: false,
  liga: false, dlig: false, rclt: false, curs: false, kern: false, rvrn: false, case: false, frac: false, sups: false, subs: false }

// métricas das fontes, guardadas entre chamadas (a função reaproveita a instância)
const METRICAS = new WeakMap()
function metricas(fontkit, bytes) {
  let m = METRICAS.get(bytes)
  if (!m) {
    const font = fontkit.create(bytes)
    m = { font, tem: new Set(font.characterSet), adv: new Map() }
    METRICAS.set(bytes, m)
  }
  return m
}

export async function montarPDF(o) {
  const { PDFDocument, rgb, PDFName, PDFHexString, fontkit, E } = o
  const r = o.apostila
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)

  // ------------------------------------------------------------ cores e fontes
  const C = {}
  for (const k of Object.keys(E.cores)) C[k] = hex(rgb, E.cores[k])
  C.branco = rgb(1, 1, 1)
  C.cinzaClaro = hex(rgb, '#F8FAFC')
  C.citaFundo = hex(rgb, '#F8FAFD')
  C.creme = hex(rgb, '#FBFAF6')
  C.ouroTexto = hex(rgb, '#8A6508')
  C.azulTexto = hex(rgb, '#9FB0CC')

  const F = {}, TEM = {}, ADV = {}
  for (const [k, bytes] of Object.entries(o.fontes)) {
    F[k] = await doc.embedFont(bytes, { subset: true, features: SEM_RECURSOS })
    // codificação direta caractere → glifo (com todos os recursos OpenType desligados, o layout do
    // fontkit dá o mesmo resultado e era o trecho mais caro); mesma palavra reaproveita o resultado
    const emb = F[k].embedder, memo = new Map(), porCp = new Map()
    if (emb && emb.subset && typeof emb.subset.includeGlyph === 'function' && emb.glyphIdMap) {
      F[k].encodeText = (t) => {
        let h = memo.get(t)
        if (h) return h
        let hex = ''
        for (const ch of t) {
          const cp = ch.codePointAt(0)
          let id = porCp.get(cp)
          if (id === undefined) {
            const g = emb.font.glyphForCodePoint(cp)
            id = emb.subset.includeGlyph(g)
            emb.glyphs[id - 1] = g
            emb.glyphIdMap.set(g.id, id)
            emb.glyphCache.invalidate()
            porCp.set(cp, id)
          }
          hex += id.toString(16).padStart(4, '0')
        }
        h = PDFHexString.of(hex)
        memo.set(t, h)
        return h
      }
    }
    const m = metricas(fontkit, bytes)
    TEM[k] = m.tem; ADV[k] = m
  }
  const reserva = 'dejavu'
  let descartados = 0

  // ------------------------------------------------------------ texto
  // separa o texto por fonte: o que a fonte principal não tem vai para a reserva
  function segmentos(texto, fk) {
    const out = []
    let cur = '', ck = null
    for (const ch of String(texto).replace(/\t/g, '    ')) {
      const cp = ch.codePointAt(0)
      if (cp < 32) continue
      let k = TEM[fk].has(cp) ? fk : TEM[reserva].has(cp) ? reserva : null
      if (k === null) { descartados++; continue }
      if (k !== ck && cur) { out.push({ t: cur, k: ck }); cur = '' }
      ck = k; cur += ch
    }
    if (cur) out.push({ t: cur, k: ck })
    return out
  }
  // largura pela tabela de avanço de cada caractere (a mesma que o PDF usa para posicionar);
  // muito mais rápida que medir com o motor de layout a cada palavra
  function largura(t, k, s) {
    const m = ADV[k]
    let w = 0
    for (const ch of t) {
      let a = m.adv.get(ch)
      if (a === undefined) { const g = m.font.glyphForCodePoint(ch.codePointAt(0)); a = (g ? g.advanceWidth : 0) / m.font.unitsPerEm; m.adv.set(ch, a) }
      w += a
    }
    return w * s
  }
  function fonteDe(run, est) {
    if (run.c || est.fam === 'mono') return 'mono'
    if (est.fam === 'serif') return run.b ? 'serif600' : run.i ? 'serif400i' : 'serif400'
    const peso = run.b ? Math.max(est.peso || 400, 700) : (est.peso || 400)
    if (run.i) return peso >= 600 ? 'sans600i' : 'sans400i'
    return peso >= 800 ? 'sans800' : peso >= 700 ? 'sans700' : peso >= 600 ? 'sans600' : 'sans400'
  }
  // quebra trechos formatados em linhas pela largura real
  function linhas(inl, est, lw) {
    const s = est.size
    // palavras = pedaços sem espaço entre si (negrito no meio da palavra continua a mesma palavra)
    const palavras = []
    let pal = null, espacoPendente = false
    for (const run of inl) {
      const k0 = fonteDe(run, est)
      const sz = run.c ? s * 0.9 : s
      const cor = run.cor || (run.b && est.corForte) || est.cor
      for (const parte of String(run.t).split(/(\s+)/)) {
        if (!parte) continue
        if (/^\s+$/.test(parte)) { if (pal) { palavras.push(pal); pal = null } espacoPendente = true; continue }
        if (!pal) { pal = { ps: [], esp: espacoPendente && palavras.length > 0 }; espacoPendente = false }
        for (const sg of segmentos(parte, k0)) pal.ps.push({ t: sg.t, k: sg.k, s: sz, cor, w: largura(sg.t, sg.k, sz) })
      }
    }
    if (pal) palavras.push(pal)
    const esp = largura(' ', 'sans400', s)
    const out = []
    let cur = [], w = 0
    const quebra = () => { out.push({ itens: cur, w }); cur = []; w = 0 }
    for (const p of palavras) {
      if (!p.ps.length) continue
      const pw = p.ps.reduce((a, x) => a + x.w, 0)
      const gap = cur.length && p.esp ? esp : 0
      if (cur.length && w + gap + pw > lw) quebra()
      if (pw > lw) {
        // palavra maior que a linha: quebra por caractere
        for (const x of p.ps) {
          for (const ch of x.t) {
            const cw = largura(ch, x.k, x.s)
            if (w + cw > lw && cur.length) quebra()
            cur.push({ t: ch, k: x.k, s: x.s, cor: x.cor, w: cw, x: w }); w += cw
          }
        }
        continue
      }
      let x = w + (cur.length && p.esp ? esp : 0)
      for (const it of p.ps) { cur.push({ ...it, x }); x += it.w }
      w = x
    }
    if (cur.length) quebra()
    return out
  }

  // ------------------------------------------------------------ páginas
  const pags = []
  let P = -1, y = 0
  let cx = MARGEM, cw = LARG
  const abertas = []
  function novaPagina(tipo = 'conteudo') {
    const antiga = P
    const page = doc.addPage([W, H])
    pags.push({ page, ops: [], fundos: [], tipo })
    P = pags.length - 1
    for (const b of abertas) {
      if (antiga >= 0) b.segs.push({ p: b.topo.p, y1: b.topo.y, y2: BASE - 4 })
      b.topo = { p: P, y: TOPO + 6 }
    }
    y = TOPO - (abertas.length ? 10 : 0)
  }
  function garantir(h) { if (y - h < BASE) novaPagina() }
  function op(fn) { pags[P].ops.push(fn) }
  const desenhado = []   // todo texto desenhado, para a verificação "nada se perde"
  function textoCru(t, x, yy, k, s, cor) { const pg = pags[P].page; op(() => pg.drawText(t, { x, y: yy, size: s, font: F[k], color: cor })) }
  function texto(t, x, yy, k, s, cor) { desenhado.push(t); textoCru(t, x, yy, k, s, cor) }
  function ret(x, yy, w, h, cor, borda, bw) {
    const pg = pags[P].page
    op(() => pg.drawRectangle({ x, y: yy, width: w, height: h, color: cor, borderColor: borda, borderWidth: borda ? (bw || 0.6) : 0 }))
  }
  function linha(x1, y1, x2, y2, cor, esp, traco) {
    const pg = pags[P].page
    op(() => pg.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: esp || 0.6, color: cor, dashArray: traco }))
  }
  // desenha uma linha já medida; o espaço entre palavras vira caractere de verdade
  // (copiar/colar e busca no leitor de PDF funcionam)
  // trechos seguidos com a mesma fonte, tamanho e cor saem num só comando (mesma posição final:
  // o espaço desenhado tem a largura do espaço medido) — reduz o custo de CPU do gerador
  const mesmaCor = (a, b) => a === b || (a && b && a.red === b.red && a.green === b.green && a.blue === b.blue)
  function linhaTxt(l, x0, base, cor) {
    const its = l.itens
    let linhaTexto = ''
    let grupo = null
    const solta = () => { if (grupo) textoCru(grupo.t, x0 + grupo.x, base, grupo.k, grupo.s, grupo.cor); grupo = null }
    for (let i = 0; i < its.length; i++) {
      const it = its[i], prox = its[i + 1]
      const comEspaco = prox && prox.x > it.x + it.w + 0.5
      const t = comEspaco ? it.t + ' ' : it.t
      linhaTexto += t
      const c = cor || it.cor
      if (grupo && grupo.k === it.k && grupo.s === it.s && mesmaCor(grupo.cor, c) && Math.abs(grupo.fim - it.x) < 0.05) {
        grupo.t += it.t
      } else { solta(); grupo = { t: it.t, x: it.x, k: it.k, s: it.s, cor: c } }
      grupo.fim = it.x + it.w
      if (comEspaco) {
        const we = largura(' ', it.k, it.s)
        if (Math.abs(prox.x - (it.x + it.w + we)) < 0.05) { grupo.t += ' '; grupo.fim += we }
        else { grupo.t += ' '; solta() }
      }
    }
    solta()
    desenhado.push(linhaTexto)
  }
  // escreve parágrafo; devolve altura usada
  function paragrafo(inl, est, opt = {}) {
    const x0 = (opt.x ?? cx), lw = (opt.w ?? cw)
    const lh = est.lh || est.size * 1.5
    const ls = linhas(inl, est, lw)
    for (const l of ls) {
      garantir(lh)
      const base = y - est.size * 1.02
      let dx = 0
      if (opt.alinhar === 'direita') dx = lw - l.w
      linhaTxt(l, x0 + dx, base)
      y -= lh
    }
    return ls.length * lh
  }
  // caixa que pode atravessar páginas: fundo, borda e barra lateral
  function abrirCaixa(est) {
    const b = { est, segs: [], topo: { p: P, y }, cx, cw, prof: abertas.length }
    abertas.push(b)
    const pad = est.pad ?? 12
    cx += pad + (est.barra ? 3 : 0); cw -= 2 * pad + (est.barra ? 3 : 0)
    y -= est.padTopo ?? 10
    return b
  }
  function fecharCaixa(b) {
    y -= b.est.padBase ?? 8
    b.segs.push({ p: P, y1: b.topo.y, y2: y })
    abertas.pop()
    cx = b.cx; cw = b.cw
    for (const s of b.segs) {
      const pg = pags[s.p].page, h = s.y1 - s.y2
      if (h <= 0) continue
      const fx = b.cx, fw = b.cw
      pags[s.p].fundos.push({ prof: b.prof, fn: () => {
        pg.drawRectangle({ x: fx, y: s.y2, width: fw, height: h, color: b.est.fundo, borderColor: b.est.borda, borderWidth: b.est.borda ? 0.7 : 0 })
        if (b.est.barra) pg.drawRectangle({ x: fx, y: s.y2, width: 3.2, height: h, color: b.est.barra })
      } })
    }
    y -= 8
  }
  function selo(txt, x, yy, fundo, cor, s = 6.6) {
    const t = txt.toUpperCase(), w = largura(t, 'sans800', s) + 10
    ret(x, yy - 3.2, w, s + 6, fundo)
    texto(t, x + 5, yy, 'sans800', s, cor)
    return w
  }

  // ------------------------------------------------------------ estilos
  const EST = {
    p: { size: 10.6, lh: 15.6, cor: C.texto, corForte: C.navy },
    com: { size: 9.9, lh: 14.4, cor: C.suave, corForte: C.texto },
    lei: { size: 10.4, lh: 15.6, cor: hex(rgb, '#1F2530'), fam: 'serif' },
    h3: { size: 12.2, lh: 16.5, cor: C.azul, peso: 700 },
    h4: { size: 11.2, lh: 15.5, cor: C.navy, peso: 700 },
    tab: { size: 9.2, lh: 12.6, cor: C.texto, corForte: C.navy },
    tabCab: { size: 9.2, lh: 12.6, cor: C.branco, peso: 700 },
    mono: { size: 8, lh: 10.6, cor: C.texto, fam: 'mono' }
  }
  const CAIXA = {
    bizu: { fundo: C.ouroClaro, borda: C.ouroBorda, barra: C.ouro, rot: C.ouro },
    criticos: { fundo: C.ouroClaro, borda: C.ouroBorda, barra: C.ouro, rot: C.ouro },
    atencao: { fundo: C.azulClaro, borda: C.azulBorda, barra: C.azul, rot: C.azul },
    pegadinha: { fundo: C.vermelhoClaro, borda: C.vermelhoBorda, barra: C.vermelho, rot: C.vermelho },
    resumo: { fundo: C.verdeClaro, borda: C.verdeBorda, barra: C.verde, rot: C.verde },
    revisao: { fundo: C.verdeClaro, borda: C.verdeBorda, barra: C.verde, rot: C.verde },
    exemplo: { fundo: hex(rgb, '#F7F9FC'), borda: C.cinza2, barra: hex(rgb, '#4A5568'), rot: hex(rgb, '#4A5568') },
    doutrina: { fundo: C.roxoClaro, borda: C.roxoBorda, barra: C.roxo, rot: C.roxo },
    comparacao: { fundo: C.branco, borda: C.cinza2, barra: C.navy, rot: C.navy },
    lei: { fundo: C.branco, borda: C.cinza2, barra: C.navy, rot: C.navy },
    juris: { fundo: C.branco, borda: C.cinza2, barra: C.navy, rot: C.navy },
    questao: { fundo: C.branco, borda: C.cinza2, barra: C.azul, rot: C.azul }
  }

  // ------------------------------------------------------------ blocos
  const sumario = []
  function titulo2(sec) {
    garantir(140)   // título nunca fica sozinho no pé da página
    y -= 16
    const est = { size: 14, lh: 19, cor: C.navy, peso: 700 }
    const nw = sec.num ? largura(sec.num, 'sans800', 14) + 8 : 0
    const destY = y + 10
    const selo2 = E.SELO_SECAO[sec.tipo]
    const ls = linhas(sec.titulo, est, cw - nw - (selo2 ? 90 : 0))
    if (sec.num) texto(sec.num, cx, y - 14 * 1.02, 'sans800', 14, C.ouro)
    let yy = y
    for (const l of ls) { linhaTxt(l, cx + nw, yy - 14 * 1.02); yy -= 19 }
    if (selo2) {
      const t = selo2, s = 6.4, sw = largura(t, 'sans800', s) + 10
      ret(cx + cw - sw, y - 12, sw, s + 6, C.branco, C.cinza2, 0.6)
      texto(t, cx + cw - sw + 5, y - 9, 'sans800', s, sec.tipo === 'pegadinhas' ? C.vermelho : sec.tipo === 'resumo' ? C.verde : sec.tipo === 'criticos' ? C.ouroTexto : C.suave)
    }
    y = yy - 4
    linha(cx, y, cx + cw, y, C.cinza2, 1.2)
    y -= 12
    sumario.push({ sec, p: P, y: destY })
  }
  function bloco(b, ctx = {}) {
    switch (b.t) {
      case 'h': {
        if (b.n <= 2) { garantir(50); y -= 10; paragrafo(b.inl, { size: 13, lh: 18, cor: C.navy, peso: 700 }); y -= 6; return }
        if (b.n === 3) {
          garantir(80); y -= 8
          const y0 = y
          paragrafo(b.inl, EST.h3, { x: cx + 10, w: cw - 10 })
          ret(cx, y + 3, 2.6, y0 - y - 4, C.ouro)
          y -= 3; return
        }
        garantir(40); y -= 5; paragrafo(b.inl, EST.h4); y -= 2; return
      }
      case 'p': paragrafo(b.inl, ctx.est || EST.p); y -= ctx.est === EST.com ? 3 : 5; return
      case 'regua': garantir(14); y -= 6; linha(cx, y, cx + cw, y, C.cinza2, 0.7); y -= 10; return
      case 'lista': return lista(b, ctx)
      case 'tabela': return tabela(b)
      case 'codigo': return codigo(b)
      case 'cita': {
        if (b.lei) return textoLegal(() => b.blocos.forEach((x) => bloco(x, { est: EST.lei })))
        garantir(30)
        const cx0 = abrirCaixa({ fundo: C.citaFundo, barra: C.azulBorda, pad: 12, padTopo: 9, padBase: 5 })
        b.blocos.forEach((x) => bloco(x, { est: { ...EST.p, cor: hex(rgb, '#2A3442') } }))
        fecharCaixa(cx0); return
      }
      case 'caixa': case 'callout': return caixa(b.k, () => b.blocos.forEach((x) => bloco(x, ctx)))
      case 'lei': return cartaoLei(b)
      case 'juris': return cartaoJuris(b)
      case 'pegadinhas': return pegadinhas(b)
      case 'questao': return questao(b)
      case 'mapa': return mapaMental(b)
      case 'links': return cartoesLink(b)
    }
  }
  // ---------------------------------------------------------- mapa mental (29/09/2026)
  // raiz em faixa escura; ramos em cartões de duas colunas, ligados à raiz por uma espinha central
  function mapaMental(b) {
    const PAL = [C.azul, C.ouro, C.verde, C.roxo, C.vermelho, C.navy]
    const estT = { size: 10.4, lh: 13.6, cor: C.navy, peso: 700 }
    const estI = { size: 9.3, lh: 12.6, cor: C.texto, corForte: C.navy }
    const gap = 16, colW = (cw - gap) / 2, pad = 9
    const raiz = [{ t: String(b.raiz || ''), b: true, i: false, c: false }]
    const lr = linhas(raiz, { size: 12.5, lh: 16, cor: C.branco, peso: 800 }, cw - 40)
    const hr = 18 + lr.length * 16
    garantir(hr + 90)
    y -= 4
    ret(cx, y - hr, cw, hr, C.navy)
    ret(cx, y - hr, 4, hr, C.ouro)
    let yy = y - 13 - 12.5
    for (const l of lr) { linhaTxt({ ...l, itens: l.itens }, cx + (cw - l.w) / 2, yy, C.branco); yy -= 16 }
    y -= hr
    const meio = cx + cw / 2
    const medir = (r) => {
      const lt = linhas([{ t: r.titulo, b: true, i: false, c: false }], estT, colW - 2 * pad - 6)
      const li = (r.itens || []).map((it) => linhas([{ t: it, b: false, i: false, c: false }], estI, colW - 2 * pad - 16))
      return { lt, li, h: pad + lt.length * estT.lh + 4 + li.reduce((a, x) => a + x.length * estI.lh + 2, 0) + pad }
    }
    const ramos = b.ramos || []
    for (let i = 0; i < ramos.length; i += 2) {
      const par = ramos.slice(i, i + 2).map(medir)
      const hmax = Math.max(...par.map((m) => m.h))
      const novaPag = y - (hmax + 22) < BASE
      garantir(hmax + 22)
      const topoLinha = novaPag ? y : y
      y -= 18
      // espinha e cotovelos
      linha(meio, topoLinha, meio, y - 10, C.cinza2, 1.4)
      par.forEach((m, k) => {
        const x = cx + k * (colW + gap)
        const cor = PAL[(i + k) % PAL.length]
        const xm = k === 0 ? x + colW : x
        linha(meio, y - 10, xm, y - 10, C.cinza2, 1.4)
        ret(x, y - m.h, colW, m.h, C.cinzaClaro, C.cinza2, 0.7)
        ret(x, y - m.h, 3.4, m.h, cor)
        let yc = y - pad - estT.size
        for (const l of m.lt) { linhaTxt(l, x + pad + 4, yc, C.navy); yc -= estT.lh }
        yc -= 4
        m.li.forEach((ls) => {
          ret(x + pad + 5, yc + 2.2, 3, 3, cor)
          for (const l of ls) { linhaTxt(l, x + pad + 13, yc); yc -= estI.lh }
          yc -= 2
        })
      })
      y -= hmax
    }
    y -= 12
  }
  // ---------------------------------------------------------- cartões com link (vídeos)
  function cartoesLink(b) {
    const estT = { size: 10.4, lh: 14, cor: C.navy, peso: 700 }
    const estS = { size: 8.8, lh: 12, cor: C.suave }
    for (const it of b.itens || []) {
      const lt = linhas([{ t: it.rot, b: true, i: false, c: false }], estT, cw - 90)
      const ln = it.nota ? linhas([{ t: it.nota, b: false, i: false, c: false }], estS, cw - 90) : []
      const h = 12 + lt.length * 14 + 12 + ln.length * 12 + 14 + 8
      garantir(h + 8)
      const x = cx, y0 = y
      ret(x, y - h, cw, h, C.branco, C.cinza2, 0.8)
      ret(x, y - h, 3.4, h, C.vermelho)
      // selo "assistir"
      const sw = largura('ASSISTIR', 'sans800', 7) + 22
      ret(x + cw - sw - 10, y - 12 - 14, sw, 16, C.vermelho)
      texto('ASSISTIR', x + cw - sw - 10 + 15, y - 12 - 14 + 5, 'sans800', 7, C.branco)
      const pg = pags[P].page
      op(() => pg.drawSvgPath('M0 0 L0 8 L6.5 4 Z', { x: x + cw - sw - 10 + 6, y: y - 12 - 14 + 12, color: C.branco }))
      let yy = y - 12 - 10.4
      for (const l of lt) { linhaTxt(l, x + 14, yy, C.navy); yy -= 14 }
      if (it.sub) { texto(it.sub, x + 14, yy - 1, 'sans600', 8.6, C.suave); yy -= 13 }
      for (const l of ln) { linhaTxt(l, x + 14, yy - 1, C.suave); yy -= 12 }
      texto(it.url, x + 14, yy - 2, 'sans600', 8.4, C.azul)
      const hexUrl = Array.from(new TextEncoder().encode(it.url)).map((c) => c.toString(16).padStart(2, '0')).join('')
      const annot = doc.context.obj({
        Type: 'Annot', Subtype: 'Link', Border: [0, 0, 0],
        Rect: [x, y0 - h, x + cw, y0],
        A: { Type: 'Action', S: 'URI', URI: PDFHexString.of(hexUrl) }
      })
      pg.node.addAnnot(doc.context.register(annot))
      y -= h + 8
    }
    y -= 4
  }
  function blocos(bl, ctx) { (bl || []).forEach((b) => bloco(b, ctx)) }
  function rotulo(txt, cor) {
    garantir(40)
    selo(txt, cx, y - 8, cor, C.branco)
    y -= 18
  }
  function caixa(k, conteudo, titulo) {
    const est = CAIXA[k] || CAIXA.atencao
    garantir(48)
    const b = abrirCaixa({ fundo: est.fundo, borda: est.borda, barra: est.barra, pad: 12, padTopo: 10 })
    rotulo(titulo || E.TIPOS_CAIXA[k] || k.toUpperCase(), est.rot)
    conteudo()
    fecharCaixa(b)
  }
  function lista(b, ctx) {
    const est = ctx.est || EST.p
    for (const it of b.itens) {
      const marca = it.marca || '•'
      const mk = b.tipo === 'bullet' ? 'sans700' : 'sans700'
      const mw = Math.max(b.tipo === 'bullet' ? 10 : 16, largura(marca, mk, est.size) + 5)
      garantir(est.lh || 15)
      texto(marca, cx + 2, y - est.size * 1.02, mk, est.size, b.tipo === 'bullet' ? C.ouro : C.azul)
      paragrafo(it.inl, est, { x: cx + 2 + mw, w: cw - 2 - mw })
      if (it.sub) { const ox = cx, ow = cw; cx += mw + 2; cw -= mw + 2; blocos(it.sub, ctx); cx = ox; cw = ow }
      y -= 2.5
    }
    y -= 4
  }
  function codigo(b) {
    const est = EST.mono
    const b0 = abrirCaixa({ fundo: C.cinza, pad: 10, padTopo: 8, padBase: 4 })
    for (const ln of b.linhas) {
      // mantém o alinhamento: quebra por caractere, nunca corta
      const ls = linhasMono(ln, est, cw)
      for (const l of ls) {
        garantir(est.lh)
        let x = cx
        for (const sg of segmentos(l, 'mono')) { texto(sg.t, x, y - est.size, sg.k, est.size, est.cor); x += largura(sg.t, sg.k, est.size) }
        y -= est.lh
      }
    }
    fecharCaixa(b0)
  }
  function linhasMono(ln, est, lw) {
    if (!ln) return ['']
    const out = []
    let cur = ''
    for (const ch of ln) {
      const t = cur + ch
      if (largura(t.replace(/[^\x20-\x7E]/g, 'M'), 'mono', est.size) > lw) { out.push(cur); cur = ch } else cur = t
    }
    out.push(cur)
    return out
  }
  function textoLegal(conteudo) {
    garantir(34)
    const b = abrirCaixa({ fundo: C.creme, barra: C.ouro, pad: 12, padTopo: 9, padBase: 4 })
    conteudo()
    fecharCaixa(b)
    y += 3
  }
  // parágrafo do cartão de lei: trechos entre aspas = texto legal (serifa); resto = comentário
  function paragrafoLei(inl) {
    const partes = []
    let atual = [], dentro = false
    for (const x of inl) {
      let buf = ''
      for (const ch of x.t) {
        const abre = !dentro && (ch === '"' || ch === '“'), fecha = dentro && (ch === '"' || ch === '”')
        if (abre) { if (buf) atual.push({ ...x, t: buf }); buf = ch; partes.push({ lei: false, inl: atual }); atual = []; dentro = true; continue }
        if (fecha) { buf += ch; atual.push({ ...x, t: buf }); buf = ''; partes.push({ lei: true, inl: atual }); atual = []; dentro = false; continue }
        buf += ch
      }
      if (buf) atual.push({ ...x, t: buf })
    }
    if (atual.length) partes.push({ lei: dentro, inl: atual })
    for (const p of partes) {
      const t = E.textoInl(p.inl).trim()
      if (!t) continue
      if (p.lei && t.length >= 25) textoLegal(() => paragrafo(p.inl, EST.lei))
      else { paragrafo(trimInl(p.inl), EST.com); y -= 3 }
    }
  }
  function trimInl(inl) {
    const r = inl.map((x) => ({ ...x }))
    if (r.length) { r[0].t = r[0].t.replace(/^\s+/, ''); r[r.length - 1].t = r[r.length - 1].t.replace(/\s+$/, '') }
    return r.filter((x) => x.t)
  }
  function cabecalhoFaixa(desenhar, altura, fundo) {
    // faixa de cabeçalho que ocupa a largura toda da caixa atual
    const x0 = cx - 12, w0 = cw + 24
    ret(x0, y - altura, w0, altura, fundo)
    desenhar(x0, w0)
    y -= altura
  }
  function cartaoLei(b) {
    const ref = E.textoInl(b.ref).replace(/[\s:—–-]+$/, '')
    const refInl = [{ t: ref, b: true, i: false, c: false }]
    garantir(70)
    const bx = abrirCaixa({ fundo: C.branco, borda: C.cinza2, pad: 12, padTopo: 0, padBase: 4 })
    const est = { size: 9.2, lh: 13, cor: C.branco, peso: 700 }
    const ls = linhas(refInl, est, cw - 70)
    const alt = ls.length * 13 + 10
    cabecalhoFaixa((x0, w0) => {
      let yy = y - 5
      for (const l of ls) { linhaTxt(l, cx, yy - 9.2, C.branco); yy -= 13 }
      const t = 'TEXTO LEGAL', tw = largura(t, 'sans800', 6.4)
      texto(t, x0 + w0 - tw - 10, y - 13, 'sans800', 6.4, C.ouroBorda)
    }, alt, C.navy)
    y -= 8
    for (const x of b.blocos) {
      if (x.t === 'p') paragrafoLei(x.inl)
      else if (x.t === 'cita') textoLegal(() => x.blocos.forEach((z) => bloco(z, { est: EST.lei })))
      else bloco(x, { est: EST.com })
    }
    fecharCaixa(bx)
  }
  function cartaoJuris(b) {
    garantir(64)
    const bx = abrirCaixa({ fundo: C.branco, borda: C.cinza2, pad: 12, padTopo: 0, padBase: 2 })
    const est = { size: 10, lh: 14, cor: C.navy, peso: 700 }
    let xs = cx
    const pills = b.selos || []
    const titLs = linhas(b.titulo, est, cw)
    const alt = (pills.length ? 18 : 6) + titLs.length * 14 + 6
    cabecalhoFaixa(() => {
      let yy = y - 6
      if (pills.length) {
        pills.forEach((s, i) => { xs += selo(s, xs, yy - 7, i ? C.branco : C.navy, i ? C.navy : C.branco, 6.2) + 4 })
        yy -= 17
      }
      for (const l of titLs) { linhaTxt(l, cx, yy - 10.2); yy -= 14 }
    }, alt, C.cinza)
    y -= 8
    blocos(b.blocos)
    fecharCaixa(bx)
  }
  function pegadinhas(b) {
    garantir(60)
    const est = CAIXA.pegadinha
    const bx = abrirCaixa({ fundo: est.fundo, borda: est.borda, barra: est.barra, pad: 12, padTopo: 10 })
    rotulo('PEGADINHA', est.rot)
    b.itens.forEach((it, i) => {
      if (i) { garantir(24); y -= 3; linha(cx, y, cx + cw, y, C.vermelhoBorda, 0.7, [2.5, 2]); y -= 7 }
      garantir(30)
      texto('✗', cx, y - 10.2, 'dejavu', 10, C.vermelho)
      const af = (it.marca ? [{ t: it.marca + ' ', b: false, i: true, c: false }] : []).concat(it.afirmacao.map((x) => ({ ...x, i: true })))
      paragrafo(af, { size: 10, lh: 15, cor: hex(rgb, '#3A1F1C'), corForte: hex(rgb, '#3A1F1C') }, { x: cx + 15, w: cw - 15 })
      const ox = cx, ow = cw; cx += 15; cw -= 15
      blocos(it.correcao, { est: { ...EST.p, size: 9.6, lh: 14.4 } })
      cx = ox; cw = ow
    })
    fecharCaixa(bx)
  }
  function questao(b) {
    garantir(90)
    const bx = abrirCaixa({ fundo: C.branco, borda: C.cinza2, barra: C.azul, pad: 12, padTopo: 10 })
    paragrafo(b.rotulo.map((x) => ({ ...x, t: x.t.toUpperCase(), b: true })), { size: 8.6, lh: 13, cor: C.azul, peso: 800 })
    y -= 3
    blocos(b.enunciado)
    for (const a of b.alts) {
      garantir(20)
      const r0 = 7.2, cxl = cx + r0 + 1, cyl = y - 7.4
      const pg = pags[P].page
      op(() => pg.drawCircle({ x: cxl, y: cyl, size: r0, color: C.cinza }))
      const l = a.letra, lw2 = largura(l, 'sans800', 8)
      texto(l, cxl - lw2 / 2, cyl - 2.9, 'sans800', 8, C.azul)
      paragrafo(a.inl, EST.p, { x: cx + 22, w: cw - 22 })
      if (a.sub) { const ox = cx, ow = cw; cx += 22; cw -= 22; blocos(a.sub); cx = ox; cw = ow }
      y -= 3
    }
    y -= 2
    garantir(40)
    const g = abrirCaixa({ fundo: C.verdeClaro, borda: C.verdeBorda, pad: 10, padTopo: 8, padBase: 4 })
    paragrafo(b.gabInl, { ...EST.p, corForte: C.verde })
    y -= 3
    blocos(b.comentario)
    fecharCaixa(g)
    y += 4
    fecharCaixa(bx)
  }
  function tabela(b) {
    const nc = Math.max(b.cab ? b.cab.length : 0, ...b.linhas.map((l) => l.length))
    const pad = 5.5
    const todas = (b.cab ? [b.cab] : []).concat(b.linhas)
    // cada coluna precisa caber a sua maior palavra; se não couber, a fonte da tabela diminui
    let tam = nc >= 5 ? 8.4 : nc === 4 ? 8.8 : 9.2
    let nat
    const medir = (sz) => {
      const out = []
      for (let c = 0; c < nc; c++) {
        let maior = 0, total = 0
        for (let li = 0; li < todas.length; li++) {
          const inl = todas[li][c] || []
          const k = (b.cab && li === 0) || c === 0 ? 'sans700' : 'sans700'
          for (const w of E.textoInl(inl).split(/\s+/)) if (w) maior = Math.max(maior, largura(w, k, sz))
          total = Math.max(total, largura(E.textoInl(inl), 'sans400', sz))
        }
        out.push({ min: maior + pad * 2 + 1, ideal: Math.min(total, cw * 0.6) + pad * 2 + 1 })
      }
      return out
    }
    nat = medir(tam)
    while (nat.reduce((a, x) => a + x.min, 0) > cw && tam > 6.6) { tam -= 0.3; nat = medir(tam) }
    const est = { ...EST.tab, size: tam, lh: tam * 1.42 }
    const estC = { ...EST.tabCab, size: tam, lh: tam * 1.42 }
    let cols = nat.map((x) => x.min)
    const sobra = cw - cols.reduce((a, x) => a + x, 0)
    if (sobra > 0) {
      const desejo = nat.map((x) => Math.max(0, x.ideal - x.min))
      const somaD = desejo.reduce((a, x) => a + x, 0)
      if (somaD > 0) {
        const f = Math.min(1, sobra / somaD)
        cols = cols.map((x, i) => x + desejo[i] * f)
      }
      const resto = cw - cols.reduce((a, x) => a + x, 0)
      if (resto > 0) cols = cols.map((x) => x + resto / nc)
    } else {
      const f = cw / cols.reduce((a, x) => a + x, 0)
      cols = cols.map((x) => x * f)
    }
    const alturaLinha = (row, e) => {
      let mx = 1
      for (let c = 0; c < nc; c++) mx = Math.max(mx, linhas(row[c] || [], e, cols[c] - pad * 2).length)
      return mx * e.lh + pad * 2
    }
    const desenhar = (row, e, fundo, primeiraCol) => {
      const h = alturaLinha(row, e)
      garantir(h)
      ret(cx, y - h, cw, h, fundo)
      let x = cx
      for (let c = 0; c < nc; c++) {
        const ee = c === 0 && primeiraCol ? { ...e, peso: 600, cor: C.navy } : e
        const ls = linhas(row[c] || [], ee, cols[c] - pad * 2)
        let yy = y - pad
        for (const l of ls) { linhaTxt(l, x + pad, yy - e.size * 1.0); yy -= e.lh }
        if (c > 0) linha(x, y, x, y - h, C.cinza2, 0.5)
        x += cols[c]
      }
      linha(cx, y - h, cx + cw, y - h, C.cinza2, 0.5)
      y -= h
    }
    y -= 4
    const hCab = b.cab ? alturaLinha(b.cab, estC) : 0
    garantir(hCab + (b.linhas[0] ? alturaLinha(b.linhas[0], est) : 0) + 4)
    const topo = { p: P, y }
    if (b.cab) desenhar(b.cab, estC, C.navy, false)
    let zebra = false
    for (const l of b.linhas) {
      const h = alturaLinha(l, est)
      if (y - h < BASE) {
        contorno(topo, y)
        novaPagina()
        topo.p = P; topo.y = y
        if (b.cab) desenhar(b.cab, estC, C.navy, false)
      }
      desenhar(l, est, zebra ? C.cinzaClaro : C.branco, true)
      zebra = !zebra
    }
    contorno(topo, y)
    y -= 12
  }
  function contorno(topo, yFim) {
    const pg = pags[topo.p].page, x = cx, w = cw, y1 = topo.y
    pags[topo.p].ops.push(() => pg.drawRectangle({ x, y: yFim, width: w, height: y1 - yFim, borderColor: C.cinza2, borderWidth: 0.7 }))
  }

  // ------------------------------------------------------------ montagem
  const d = o.arvore
  const titulo = d.titulo ? E.textoInl(d.titulo) : String(r.titulo || r.tema || 'Apostila')
  // Dois cursos: PM-SP Soldado e GCM Geral.
  const ROTULO_TRILHA = { 'gcm-geral': 'GCM · Guarda Civil Municipal', 'pm-sp-soldado': 'PM-SP · Soldado PM 2ª Classe' }
  const RODAPE_CAPA = { 'gcm-geral': 'Guarda Civil Municipal · Estudo para concursos', 'pm-sp-soldado': 'Polícia Militar do Estado de São Paulo · Estudo para concursos' }
  const trilha = ROTULO_TRILHA[r.concurso] || String(r.concurso || 'CURSO').toUpperCase()
  doc.setTitle(titulo)
  doc.setAuthor('Bizu do Concurseiro X')
  doc.setSubject(String(r.materia || ''))
  doc.setCreator('Bizu do Concurseiro X — padrão editorial')
  doc.setProducer('Bizu do Concurseiro X')
  doc.setLanguage('pt-BR')

  // capa
  novaPagina('capa')
  {
    const pg = pags[P].page
    const topoH = 330
    ret(0, H - topoH, W, topoH, C.navy)
    ret(0, H - topoH, 10, topoH, C.ouro)
    texto('BIZU DO CONCURSEIRO X', MARGEM, H - 86, 'sans800', 13, C.ouroBorda)
    if (d.kicker) texto(d.kicker.toUpperCase(), MARGEM + largura('BIZU DO CONCURSEIRO X', 'sans800', 13) + 12, H - 86, 'sans600', 9.5, C.azulTexto)
    texto(trilha.toUpperCase(), MARGEM, H - 112, 'sans700', 8.5, C.azulTexto)
    texto(String(r.materia || '').toUpperCase(), MARGEM, H - 127, 'sans700', 8.5, C.azulTexto)
    let yy = H - 170
    const ls = linhas(d.titulo || [{ t: titulo, b: false, i: false, c: false }], { size: 26, lh: 31, cor: C.branco, peso: 800, corForte: C.branco }, LARG)
    for (const l of ls.slice(0, 5)) { linhaTxt(l, MARGEM, yy, C.branco); yy -= 31 }
    if (r.tema && r.tema !== titulo && norm(r.tema) !== norm(titulo)) {
      yy -= 2
      for (const l of linhas([{ t: String(r.tema), b: false, i: false, c: false }], { size: 10.5, lh: 15, cor: C.azulTexto }, LARG).slice(0, 3)) {
        linhaTxt(l, MARGEM, yy, C.azulTexto); yy -= 15
      }
    }
    ret(MARGEM, H - topoH + 34, 84, 3, C.ouro)
    // ficha
    y = H - topoH - 40
    if (d.meta.length) {
      for (const m of d.meta) {
        texto(m.rotulo.toUpperCase(), MARGEM, y, 'sans800', 7, C.suave)
        y -= 4
        paragrafo(m.valor, { size: 11, lh: 16, cor: C.navy, peso: 600 }, { x: MARGEM, w: LARG })
        y -= 10
      }
    }
    // o que tem dentro
    const cont = { secoes: d.secoes.filter((s) => s.nivel === 2).length, tabelas: 0, questoes: 0, lei: 0, juris: 0 }
    const contar = (bl) => (bl || []).forEach((b) => {
      if (b.t === 'tabela') cont.tabelas++
      if (b.t === 'questao') cont.questoes++
      if (b.t === 'lei') cont.lei++
      if (b.t === 'juris') cont.juris++
      if (b.blocos) contar(b.blocos)
    })
    contar(d.preambulo); d.secoes.forEach((s) => contar(s.blocos))
    const itens = [[cont.secoes, 'seções'], [cont.tabelas, 'quadros'], [cont.lei, 'dispositivos de lei'], [cont.juris, 'julgados e súmulas'], [cont.questoes, 'questões comentadas']].filter((x) => x[0])
    y -= 8
    const bw = LARG / itens.length
    itens.forEach(([n, rot], i) => {
      const x = MARGEM + i * bw
      ret(x + 2, y - 50, bw - 4, 50, C.cinza)
      texto(String(n), x + 12, y - 26, 'sans800', 18, C.navy)
      texto(rot, x + 12, y - 41, 'sans600', 7.4, C.suave)
    })
    y -= 72
    texto(RODAPE_CAPA[r.concurso] || 'Estudo para concursos', MARGEM, 96, 'sans600', 8.5, C.suave)
    const quando = (o.agora || new Date()).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
    texto('Gerado em ' + quando + ' a partir da versão atual do material no site.', MARGEM, 82, 'sans400', 7.6, C.suave)
    ret(MARGEM, 70, LARG, 0.8, C.cinza2)
    void pg
  }
  function norm(s) { return E.norm(String(s || '')).replace(/[^A-Z0-9]/g, '') }

  // páginas do sumário (preenchidas no fim)
  const secs2 = d.secoes.filter((s) => s.nivel === 2 || s.nivel === 1)
  const POR_PAG = 24
  const nSum = secs2.length >= 3 ? Math.ceil(secs2.length / POR_PAG) : 0
  const pagsSum = []
  for (let i = 0; i < nSum; i++) { novaPagina('sumario'); pagsSum.push(P) }

  // conteúdo
  novaPagina()
  if (d.preambulo.length) blocos(d.preambulo)
  for (const s of d.secoes) {
    titulo2(s)
    if (s.tipo === 'resumo') caixa('revisao', () => blocos(s.blocos))
    else if (s.tipo === 'criticos') caixa('criticos', () => blocos(s.blocos), /MAIS CAI/.test(E.norm(E.textoInl(s.titulo))) ? 'O QUE MAIS CAI' : 'MAIS COBRADO')
    else blocos(s.blocos)
  }

  // sumário
  const total = pags.length
  pagsSum.forEach((pi, i) => {
    P = pi
    const pg = pags[pi].page
    let yy = TOPO - 6
    if (i === 0) {
      texto('Nesta apostila', MARGEM, yy - 20, 'sans800', 19, C.navy)
      ret(MARGEM, yy - 32, 48, 3, C.ouro)
      yy -= 62
    }
    for (const it of sumario.filter((x) => secs2.includes(x.sec)).slice(i * POR_PAG, (i + 1) * POR_PAG)) {
      const num = it.sec.num || ''
      const np = String(it.p + 1)
      const est = { size: 10.2, lh: 14, cor: C.texto }
      const tw = LARG - 64
      const ls = linhas(it.sec.titulo, est, tw)
      const primeira = yy
      if (num) texto(num, MARGEM, yy - 10.4, 'sans800', 10.2, C.ouro)
      ls.forEach((l, k) => { linhaTxt(l, MARGEM + 24, yy - 10.4 - k * 14) })
      const ult = ls[ls.length - 1] || { w: 0 }
      const yl = yy - 10.4 - (ls.length - 1) * 14
      const nw = largura(np, 'sans700', 10.2)
      let px = MARGEM + 24 + ult.w + 6
      const fim = W - MARGEM - nw - 6
      const pontos = []
      while (px < fim) { pontos.push(px); px += 4 }
      const pontilhado = pontos.length ? '.'.repeat(pontos.length) : ''
      if (pontilhado) {
        const x0 = MARGEM + 24 + ult.w + 6
        op(() => { for (const x of pontos) pg.drawText('.', { x, y: yl, size: 10.2, font: F.sans400, color: C.cinza2 }) })
        void x0
      }
      texto(np, W - MARGEM - nw, yl, 'sans700', 10.2, C.azul)
      // link clicável para a seção
      const destino = pags[it.p].page.ref
      const annot = doc.context.obj({
        Type: 'Annot', Subtype: 'Link', Border: [0, 0, 0],
        Rect: [MARGEM, yl - 4, W - MARGEM, primeira],
        Dest: [destino, 'XYZ', null, it.y + 20, null]
      })
      pg.node.addAnnot(doc.context.register(annot))
      yy -= ls.length * 14 + 9
    }
  })

  // marcadores de navegação (painel lateral do leitor de PDF)
  if (sumario.length) {
    const raiz = doc.context.nextRef()
    const refs = sumario.map(() => doc.context.nextRef())
    sumario.forEach((it, i) => {
      const dict = {
        Title: PDFHexString.fromText(((it.sec.num ? it.sec.num + '. ' : '') + E.textoInl(it.sec.titulo)).replace(/\s+/g, ' ')),
        Parent: raiz,
        Dest: [pags[it.p].page.ref, 'XYZ', null, it.y + 20, null]
      }
      if (i > 0) dict.Prev = refs[i - 1]
      if (i < refs.length - 1) dict.Next = refs[i + 1]
      doc.context.assign(refs[i], doc.context.obj(dict))
    })
    doc.context.assign(raiz, doc.context.obj({ Type: 'Outlines', First: refs[0], Last: refs[refs.length - 1], Count: refs.length }))
    doc.catalog.set(PDFName.of('Outlines'), raiz)
  }

  // fundos, conteúdo, cabeçalho e rodapé
  const cab = String(r.materia || '') + '  ·  ' + titulo
  pags.forEach((pg, i) => {
    pg.fundos.sort((a, b) => a.prof - b.prof).forEach((f) => f.fn())
    pg.ops.forEach((f) => f())
    if (pg.tipo === 'capa') return
    const p = pg.page
    p.drawText('BIZU DO CONCURSEIRO X', { x: MARGEM, y: H - 38, size: 7.5, font: F.sans800, color: C.ouro })
    let c = cab
    const maxw = LARG - 90
    while (largura(c, 'sans400', 7.5) > maxw && c.length > 8) c = c.slice(0, -2)
    if (c !== cab) c = c.trimEnd() + '…'
    const segs = segmentos(c, 'sans400')
    let x = W - MARGEM - segs.reduce((a, s) => a + largura(s.t, s.k, 7.5), 0)
    for (const s of segs) { p.drawText(s.t, { x, y: H - 38, size: 7.5, font: F[s.k], color: C.suave }); x += largura(s.t, s.k, 7.5) }
    p.drawLine({ start: { x: MARGEM, y: H - 47 }, end: { x: W - MARGEM, y: H - 47 }, thickness: 0.7, color: C.cinza2 })
    p.drawLine({ start: { x: MARGEM, y: 44 }, end: { x: W - MARGEM, y: 44 }, thickness: 0.7, color: C.cinza2 })
    p.drawText('Bizu do Concurseiro X  ·  ' + trilha + '  ·  Estudo para concursos', { x: MARGEM, y: 30, size: 7.2, font: F.sans400, color: C.suave })
    const np = 'página ' + (i + 1) + ' de ' + total
    p.drawText(np, { x: W - MARGEM - largura(np, 'sans600', 7.6), y: 30, size: 7.6, font: F.sans600, color: C.azul })
  })

  const bytes = await doc.save()
  return { bytes, paginas: total, descartados, texto: desenhado.join('\n') }
}

// ----------------------------------------------------------------- fontes
// Nome do arquivo → família/peso no Google Fonts (TTF) ou DejaVu (jsDelivr)
export const FONTES = {
  sans400: { arq: 'SourceSans3-400.ttf', google: ['Source Sans 3', 'normal', 400] },
  sans600: { arq: 'SourceSans3-600.ttf', google: ['Source Sans 3', 'normal', 600] },
  sans700: { arq: 'SourceSans3-700.ttf', google: ['Source Sans 3', 'normal', 700] },
  sans800: { arq: 'SourceSans3-800.ttf', google: ['Source Sans 3', 'normal', 800] },
  sans400i: { arq: 'SourceSans3-400i.ttf', google: ['Source Sans 3', 'italic', 400] },
  sans600i: { arq: 'SourceSans3-600i.ttf', google: ['Source Sans 3', 'italic', 600] },
  serif400: { arq: 'SourceSerif4-400.ttf', google: ['Source Serif 4', 'normal', 400] },
  serif400i: { arq: 'SourceSerif4-400i.ttf', google: ['Source Serif 4', 'italic', 400] },
  serif600: { arq: 'SourceSerif4-600.ttf', google: ['Source Serif 4', 'normal', 600] },
  dejavu: { arq: 'DejaVuSans.ttf', url: 'https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/DejaVuSans.ttf' },
  mono: { arq: 'DejaVuSansMono.ttf', url: 'https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/DejaVuSansMono.ttf' }
}
export const GOOGLE_CSS = 'https://fonts.googleapis.com/css2?family=Source+Sans+3:ital,wght@0,400;0,600;0,700;0,800;1,400;1,600&family=Source+Serif+4:ital,wght@0,400;0,600;1,400&display=swap'
