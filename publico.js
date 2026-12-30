/* Páginas públicas: Radar PM/GCM, Edital verticalizado, Degustação diária e Loja.
   Tudo vem da API do site (mesma fonte da Central Administrativa); nada é número digitado à mão. */
(function () {
  // Páginas de teste da Vercel (preview) usam a cópia de teste do servidor; o site oficial usa o servidor de produção.
  const API = (/\.vercel\.app$/.test(location.hostname) && !/^bizu-concurseiro-x\.vercel\.app$/.test(location.hostname) ? '/api-teste' : '/api');
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const fmtN = (n) => Number(n || 0).toLocaleString('pt-BR');
  const dataBR = (iso) => (iso ? new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR') : '');
  // Identificador deste navegador para a questão grátis do dia (1 por dia): guardado no navegador e enviado
  // em cada pedido — funciona mesmo onde o cookie não chega ao servidor.
  const visId = (() => { try { let v = localStorage.getItem('cx-vis'); if (!/^[a-f0-9]{32}$/.test(v || '')) { v = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now()).replace(/[^a-f0-9]/g, '').padEnd(32, '0').slice(0, 32); localStorage.setItem('cx-vis', v); } return v; } catch (e) { return null; } })();
  async function api(path, opts) {
    const o = Object.assign({ credentials: 'same-origin', headers: {} }, opts || {});
    if (visId && path.indexOf('/public/degustacao') === 0) o.headers['x-cx-vis'] = visId;
    if (o.body && typeof o.body !== 'string') { o.body = JSON.stringify(o.body); o.headers['Content-Type'] = 'application/json'; o.method = o.method || 'POST'; }
    const r = await fetch(API + path, o); const d = await r.json().catch(() => ({}));
    if (r.status >= 400 || d.error) { const e = new Error(d.message || 'Erro ' + r.status); e.status = r.status; throw e; }
    return d;
  }
  // Números da plataforma: mesma rota da página inicial (e mesma contagem da Central).
  api('/public/stats').then((s) => { $('pubStats').textContent = `${fmtN(s.questoes)} questões publicadas · ${fmtN(s.apostilas)} apostilas · ${fmtN(s.simulados)} simulados e provas`; }).catch(() => { $('pubStats').textContent = ''; });
  // Preço do plano nos cards das páginas públicas: vem do servidor (mesma fonte da /venda.html) e vira sozinho
  // depois de 31/12/2026 às 23h59 (horário de Brasília) — nunca fica anunciando o preço da reserva fora da janela.
  const agP = new URLSearchParams(location.search).get('agora'); // relógio simulado (só o servidor de teste aceita)
  if ($('pubStats')) api('/public/venda/oferta' + (agP ? '?agora=' + encodeURIComponent(agP) : '')).then((of) => {
    if (!of || of.fase === 'antes') return;
    const reais = (c) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',');
    const p = of.plano, pd = of.plano_depois, pre = of.fase === 'prelancamento';
    const el = document.createElement('div'); el.className = 'pub-preco';
    el.innerHTML = pre ? `<strong>Reserva até 31/12: 12× de ${reais(p.parcelaCentavos)}</strong> (total ${reais(p.totalCentavos)}) ou ${reais(p.pixCentavos)} no Pix · sem reserva: 12× de ${reais(pd.parcelaCentavos)} (total ${reais(pd.totalCentavos)})`
      : `<strong>12× de ${reais(pd.parcelaCentavos)}</strong> (total ${reais(pd.totalCentavos)})`;
    $('pubStats').after(el);
    const b = document.querySelector('.card.cta a.btn-pri[href="/venda.html"]'); if (b) b.textContent = pre ? 'Reservar meu preço' : 'Conhecer o plano anual';
  }).catch(() => {});
  // Logado? o botão "Entrar" vira "Ir para a área do aluno".
  let sessao = null;
  const pSessao = api('/session').then((s) => { sessao = s; const b = $('pubEntrar'); if (b) b.textContent = 'Área do aluno'; return s; }).catch(() => null);
  const filtro = (sel, attr, cb) => document.querySelectorAll(sel).forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll(sel).forEach((x) => x.setAttribute('aria-pressed', String(x === b))); cb(b.dataset[attr]);
  }));
  const pag = document.body.dataset.pagina;
  const SIGLA = { 'pm-sp-soldado': ['PM', 'pm'], 'gcm-geral': ['GCM', 'gcm'] };
  const TIPO = { edital: 'Edital publicado', cronograma: 'Cronograma', prova: 'Prova e gabarito', resultado: 'Resultado', outro: 'Comunicado' };

  /* ---------- RADAR ---------- */
  if (pag === 'radar') {
    let itens = [];
    const desenhar = (f) => {
      const l = itens.filter((x) => !f || x.curso_id === f || !x.curso_id);
      $('radarLista').innerHTML = l.length ? l.map((x) => {
        const sg = SIGLA[x.curso_id] || ['PM e GCM', ''];
        return `<article class="card item"><span class="badge ${sg[1]}">${sg[0]}</span><span class="badge">${esc(TIPO[x.tipo] || 'Comunicado')}</span>${x.oficial ? '<span class="badge ofc">Fonte oficial</span>' : ''}<span class="muted small">${dataBR(x.publicado_em)}</span>
          <h3>${esc(x.titulo)}</h3>${x.concurso ? `<div class="muted small">${esc(x.concurso)}</div>` : ''}<p class="muted">${esc(x.resumo || '')}</p>
          <div class="acoes">${x.fonte_url ? `<a class="btn" href="${esc(x.fonte_url)}" target="_blank" rel="noopener noreferrer">Ver na fonte (${esc(x.fonte_nome || 'oficial')})</a>` : ''}<a class="btn btn-pri" href="/#espera">Estudar para ${sg[0] === 'PM e GCM' ? 'PM e GCM' : sg[0]} com o Bizu</a></div></article>`;
      }).join('') : '<p class="muted">Nenhuma publicação oficial para este filtro ainda.</p>';
    };
    api('/public/radar').then((d) => { itens = d.itens; desenhar(''); }).catch((e) => { $('radarLista').innerHTML = `<p class="muted">${esc(e.message)}</p>`; });
    filtro('.filtros [data-f]', 'f', desenhar);
  }

  /* ---------- EDITAL VERTICALIZADO ---------- */
  if (pag === 'edital') {
    let curso = 'pm-sp-soldado', est = null, dom = null, permitidos = null;
    const carregar = async () => {
      $('edLista').innerHTML = '<p class="muted">Carregando…</p>';
      try {
        const [e] = await Promise.all([api('/public/edital?curso=' + curso), pSessao]);
        est = e;
        if (sessao) {
          try { dom = (await api('/dominio')).dominio || {}; } catch (er) { dom = null; }
          try { const b = await api('/bootstrap'); permitidos = (b.cursos || []).map((c) => c.id); } catch (er) { permitidos = null; }
        }
        desenhar();
      } catch (er) { $('edLista').innerHTML = `<p class="muted">${esc(er.message)}</p>`; }
    };
    const podeMarcar = () => !!(sessao && dom && permitidos && permitidos.includes(curso));
    const desenhar = () => {
      const todos = est.disciplinas.flatMap((d) => d.assuntos);
      const feito = (a) => !!(dom && (dom[a.id] || 0) >= 1);
      const pct = (l) => (l.length ? Math.round((l.filter(feito).length / l.length) * 100) : 0);
      const c = est.curso || {};
      const prog = podeMarcar() ? `<div class="prog mt1"><strong>${pct(todos)}% concluído</strong><div class="barra"><i style="width:${pct(todos)}%"></i></div><span class="muted small">${todos.filter(feito).length} de ${todos.length} assuntos marcados como estudados</span></div>`
        : sessao && permitidos && !permitidos.includes(curso) ? '<p class="muted small">Seu plano não inclui este curso; o progresso aparece só nos cursos do seu plano.</p>'
          : '<p class="muted small"><a href="/">Entre na sua conta</a> para marcar o que já estudou e ver o percentual concluído.</p>';
      $('edResumo').innerHTML = `<strong>${esc(c.nome || '')}</strong>${c.banca ? ` · <span class="muted">${esc(c.banca)}</span>` : ''}<div class="muted small">${est.disciplinas.length} disciplinas · ${todos.length} assuntos${c.edital_ref ? `<div class="small muted" style="margin-top:4px">${esc(c.edital_ref.length > 220 ? c.edital_ref.slice(0, 220).replace(/\s+\S*$/, '') + '…' : c.edital_ref)}</div>` : ''}</div>${prog}`;
      $('edLista').innerHTML = est.disciplinas.map((d) => `<details class="disc"><summary><strong>${esc(d.nome)}</strong><span class="muted small">${d.questoes ? d.questoes + ' questões na prova · ' : ''}${d.assuntos.length} assuntos${podeMarcar() ? ` · ${pct(d.assuntos)}% concluído` : ''}</span></summary>
        <div class="disc-corpo">${d.assuntos.map((a) => `<label class="ass">${podeMarcar() ? `<input type="checkbox" data-a="${esc(a.id)}" ${feito(a) ? 'checked' : ''} aria-label="Marcar ${esc(a.nome)} como estudado">` : ''}<span>${esc(a.nome)}${a.subassuntos.length ? `<div class="subs">${a.subassuntos.map(esc).join(' · ')}</div>` : ''}</span></label>`).join('')}</div></details>`).join('');
      document.querySelectorAll('#edLista [data-a]').forEach((cb) => cb.addEventListener('change', async () => {
        const id = cb.dataset.a, antes = dom[id] || 0, nivel = cb.checked ? Math.max(1, antes) : 0;
        cb.disabled = true;
        try { await api('/dominio', { body: { assunto_id: id, nivel } }); dom[id] = nivel; const abertos = [...document.querySelectorAll('#edLista details')].map((x) => x.open); desenhar(); document.querySelectorAll('#edLista details').forEach((x, i) => { x.open = abertos[i]; }); }
        catch (er) { cb.checked = !cb.checked; cb.disabled = false; alert(er.message); }
      }));
    };
    filtro('.filtros [data-c]', 'c', (c) => { curso = c; carregar(); });
    carregar();
  }

  /* ---------- DEGUSTAÇÃO DIÁRIA ---------- */
  if (pag === 'degustacao') {
    let curso = 'pm-sp-soldado';
    const NOME = { 'pm-sp-soldado': 'PM-SP', 'gcm-geral': 'GCM' }; const rest = {};
    // Demonstração: 1 questão por dia no total (PM ou GCM).
    const cont = (d) => { rest[curso] = d.restam; $('dgCont').textContent = d.restam > 0 ? 'Você tem 1 questão grátis hoje (PM ou GCM)' : 'Você já respondeu a questão grátis de hoje — volte amanhã'; ambos(); };
    const ambos = () => { $('dgAmbos').textContent = 'Acesso completo a todas as questões, simulados e apostilas no plano anual.'; };
    Object.keys(NOME).forEach((c) => api('/public/degustacao?curso=' + c).then((d) => { rest[c] = d.restam; ambos(); }).catch(() => {}));
    const carregar = async () => {
      $('dgLista').innerHTML = '<p class="muted">Carregando…</p>';
      try {
        const d = await api('/public/degustacao?curso=' + curso); cont(d);
        $('dgLista').innerHTML = d.questoes.map((q, n) => {
          const i = q.enunciado.lastIndexOf('\n\n— — —\n'); const enun = i >= 0 ? q.enunciado.slice(0, i) + '\n\n' + q.enunciado.slice(i + 8) : q.enunciado;
          return `<article class="card" data-q="${esc(q.id)}"><span class="badge">${n + 1} de ${d.questoes.length}</span><span class="badge">${q.tipo === 'real' ? 'Questão real' : 'Questão autoral Bizu'}</span><span class="badge">${esc([q.banca_ref || q.banca, q.ano].filter(Boolean).join(' · '))}</span>
          <div class="q-enun">${esc(enun)}</div>${(q.imagens || []).map((im) => `<img src="${esc(im.url)}" alt="${esc(im.alt || 'Imagem da questão')}" style="max-width:100%;border-radius:8px;margin-bottom:10px">`).join('')}
          ${q.opcoes.map((o, k) => `<button type="button" class="q-op" data-i="${k}"${d.restam <= 0 && d.respondidas[q.id] === undefined ? ' disabled' : ''}>${'ABCDE'[k]}) ${esc(o)}</button>`).join('')}<div class="q-gab" aria-live="polite">${d.restam <= 0 && d.respondidas[q.id] === undefined ? 'Você já respondeu a questão grátis de hoje. Volte amanhã — ou garanta o plano anual para ter acesso a tudo.' : ''}</div></article>`;
        }).join('');
        document.querySelectorAll('#dgLista [data-q]').forEach((card) => {
          const respondida = d.respondidas[card.dataset.q];
          if (respondida !== undefined) card.querySelector('.q-gab').textContent = 'Você já respondeu esta questão hoje (' + (respondida ? 'acertou' : 'errou') + '). Clique numa alternativa para rever o gabarito; não gasta a cota de novo.';
          card.querySelectorAll('.q-op').forEach((b) => b.addEventListener('click', async () => {
            card.querySelectorAll('.q-op').forEach((x) => { x.disabled = true; });
            try {
              const r = await api('/public/degustacao/responder', { body: { curso_id: curso, questao_id: card.dataset.q, resposta: +b.dataset.i } });
              const ops = card.querySelectorAll('.q-op'); ops[r.gabarito].classList.add('certa'); if (!r.correta) b.classList.add('errada');
              card.querySelector('.q-gab').textContent = (r.correta ? 'Você acertou! ' : 'Você errou. ') + 'Gabarito: ' + 'ABCDE'[r.gabarito] + (r.comentario ? '\n' + r.comentario : '');
              cont({ restam: r.restam, limite: d.limite });
            } catch (e) {
              card.querySelector('.q-gab').innerHTML = esc(e.message) + (e.status === 429 ? ' <a href="/venda.html">Conhecer o plano anual</a>' : '');
              card.querySelectorAll('.q-op').forEach((x) => { x.disabled = e.status === 429; });
            }
          }));
        });
      } catch (e) { $('dgLista').innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
    };
    filtro('.filtros [data-c]', 'c', (c) => { curso = c; carregar(); });
    carregar();
  }

  /* ---------- LOJA ---------- */
  if (pag === 'loja') {
    const reais = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    api('/public/loja').then((d) => {
      $('ljLista').innerHTML = d.produtos.length ? d.produtos.map((p) => {
        const sg = SIGLA[p.curso_id];
        return `<article class="card item">${sg ? `<span class="badge ${sg[1]}">${sg[0]}</span>` : '<span class="badge">PM e GCM</span>'}<h3>${esc(p.nome)}</h3><p class="muted">${esc(p.descricao || '')}</p>
          <div><strong>${p.preco_centavos ? reais(p.preco_centavos) : 'Preço a definir'}</strong></div>
          ${p.avaliacoes ? `<div class="small">★ ${String(p.avaliacoes.media).replace('.', ',')} de 5 · ${p.avaliacoes.total} ${p.avaliacoes.total === 1 ? 'avaliação' : 'avaliações'} de quem comprou</div>` : ''}
          ${p.vendidos ? `<div class="small muted">${fmtN(p.vendidos)} ${p.vendidos === 1 ? 'vendido' : 'vendidos'}</div>` : ''}
          <div class="acoes">${d.vendas_abertas ? '' : '<a class="btn btn-pri" href="/#espera">Avise-me quando abrir</a>'}</div></article>`;
      }).join('') : '<div class="card"><strong>Nenhum produto avulso disponível ainda.</strong><p class="muted">Os materiais avulsos entram aqui em breve. Enquanto isso, o conteúdo completo está no <a href="/venda.html">plano anual</a>.</p><a class="btn btn-pri" href="/venda.html">Conhecer o plano anual</a></div>';
    }).catch((e) => { $('ljLista').innerHTML = `<p class="muted">${esc(e.message)}</p>`; });
  }
})();
