/* Aba "Plano anual e demonstração" — é a única página que quem NÃO pagou vê:
   visitante, quem reservou, conta sem plano e quem teve o plano encerrado (volta para cá).
   • Demonstração: 1 questão grátis por dia (PM ou GCM), com gabarito comentado.
   • Oferta: 26–31/12 reserva (só e-mail e dados, nada é cobrado); a partir de 01/01/2027, pagamento.
   • Nenhuma conta é criada aqui: o link para criar a senha vai junto com o comprovante de pagamento.
   Preço, datas e regras vêm do servidor (/public/venda/oferta) — a mesma fonte da reserva e do pagamento. */
(function () {
  // Páginas de teste da Vercel (preview) usam a cópia de teste do servidor; o site oficial usa o servidor de produção.
  const API = (/\.vercel\.app$/.test(location.hostname) && !/^bizu-concurseiro-x\.vercel\.app$/.test(location.hostname) ? '/api-teste' : '/api');
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const reais = (c) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',');
  const dataBR = (iso) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const horaBR = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
  const prm = new URLSearchParams(location.search);
  const agoraParam = prm.get('agora');              // relógio simulado (só o servidor de teste aceita)
  const LINK = prm.get('r');                        // link pessoal da reserva/pedido (vem no e-mail)
  const SENHA = prm.get('senha');                   // link do comprovante para criar a senha
  let OF = null, desvio = 0, timer = null, PED = null, SESSAO = null;
  const T0 = Date.now(); // antirrobô: quanto tempo o formulário ficou aberto antes de enviar
  const agora = () => Date.now() + desvio;
  const qsAgora = (pre = '?') => (agoraParam ? pre + 'agora=' + encodeURIComponent(OF ? new Date(agora()).toISOString() : agoraParam) : '');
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
  const show = (id, on) => $(id).classList.toggle('hidden', !on);
  async function sair(e) { if (e) e.preventDefault(); try { await api('/logout', { method: 'POST' }); } catch (er) { /* segue */ } location.href = '/venda.html' + (agoraParam ? '?agora=' + encodeURIComponent(agoraParam) : ''); }

  api('/public/stats').then((s) => {
    $('vdNumeros').textContent = `${Number(s.questoes).toLocaleString('pt-BR')} questões publicadas (reais de provas anteriores e autorais do Bizu), ${s.simulados} simulados e provas, ${s.apostilas} apostilas`;
  }).catch(() => {});

  /* ---------- 1) criar a senha pelo link do comprovante ---------- */
  if (SENHA) {
    show('vdCarregando', false); show('vdSenha', true);
    ['vdDemo'].forEach((id) => show(id, false));
    api('/public/venda/criar-senha?t=' + encodeURIComponent(SENHA)).then((d) => {
      $('vdSenhaOla').textContent = `Olá, ${d.nome}! Pagamento confirmado. Falta só criar a senha da conta ${d.email} para entrar na plataforma.`;
    }).catch((e) => { $('vdSenhaForm').innerHTML = `<p class="vd-status erro">${esc(e.message)}</p><p><a href="/">Ir para a tela de entrada</a></p>`; });
    $('vdSenhaForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const m = $('sMsg');
      if ($('sNova').value !== $('sNova2').value) { m.textContent = 'As senhas não conferem.'; return; }
      $('sBotao').disabled = true; m.textContent = 'Salvando…';
      try { await api('/public/venda/criar-senha', { body: { t: SENHA, senha: $('sNova').value } }); m.textContent = 'Senha criada! Entrando…'; setTimeout(() => location.replace('/'), 800); }
      catch (e) { m.textContent = e.message; $('sBotao').disabled = false; }
    });
    return;
  }

  /* ---------- 2) quem chegou: sessão sem plano / plano encerrado ---------- */
  function painelConta() {
    const box = $('vdConta'), a = SESSAO && SESSAO.acesso;
    if (!SESSAO || SESSAO.admin) return;
    const b = $('pubEntrar');
    if (a && !a.bloqueado) { b.textContent = 'Área do aluno'; box.innerHTML = '<strong>Você já tem o plano anual.</strong> <a href="/">Ir para a área do aluno</a>'; show('vdConta', true); return; }
    b.textContent = 'Sair'; b.href = '#'; b.onclick = sair;
    const msg = !a ? '' : a.situacao === 'expirado' ? `<strong>Seu plano terminou em ${dataBR(a.expira_em)}.</strong> Seu histórico de estudo está guardado: assine o plano anual para continuar de onde parou.`
      : a.situacao === 'cancelado' ? '<strong>Sua compra foi cancelada</strong> e o acesso à plataforma foi encerrado.'
        : a.situacao === 'aguardando' ? `<strong>Compra confirmada!</strong> Seu acesso libera em ${dataBR(a.ativado_em)}.`
          : '<strong>Esta conta não tem um plano ativo.</strong> Enquanto isso, você pode usar a demonstração abaixo.';
    box.innerHTML = `${msg}<div class="vd-acoes"><button class="btn" type="button" id="vdSairConta">Sair</button></div>`;
    show('vdConta', true); $('vdSairConta').addEventListener('click', sair);
  }

  /* ---------- 3) demonstração: 1 questão grátis por dia ---------- */
  let dCurso = 'pm-sp-soldado';
  async function demo() {
    const box = $('vdDemoQ'); box.innerHTML = '<p class="muted">Carregando…</p>';
    try {
      const d = await api('/public/degustacao?curso=' + dCurso);
      const q = d.questoes[0]; if (!q) { box.innerHTML = '<p class="muted">Sem questão disponível agora.</p>'; return; }
      const resp = d.respondidas[q.id];
      const i = q.enunciado.lastIndexOf('\n\n— — —\n'); const enun = i >= 0 ? q.enunciado.slice(0, i) + '\n\n' + q.enunciado.slice(i + 8) : q.enunciado;
      $('vdDemoCont').textContent = d.restam > 0 || resp !== undefined ? 'Uma amostra da plataforma: 1 questão por dia, de PM ou de GCM, com gabarito comentado. Só conta quando você responde.' : 'Você já respondeu a questão grátis de hoje. Volte amanhã — ou assine o plano anual para ter acesso a tudo.';
      box.innerHTML = `<span class="badge">${q.tipo === 'real' ? 'Questão real' : 'Questão autoral Bizu'}</span><span class="badge">${esc([q.banca, q.ano].filter(Boolean).join(' · ') || (dCurso === 'gcm-geral' ? 'GCM' : 'PM-SP'))}</span>
        <div class="q-enun">${esc(enun)}</div>${(q.imagens || []).map((im) => `<img src="${esc(im.url)}" alt="${esc(im.alt || 'Imagem da questão')}" style="max-width:100%;border-radius:8px;margin-bottom:10px">`).join('')}
        ${q.opcoes.map((o, k) => `<button type="button" class="q-op" data-i="${k}"${d.restam <= 0 && resp === undefined ? ' disabled' : ''}>${'ABCDE'[k]}) ${esc(o)}</button>`).join('')}<div class="q-gab" aria-live="polite">${resp !== undefined ? 'Você já respondeu esta questão hoje (' + (resp ? 'acertou' : 'errou') + '). Clique numa alternativa para rever o gabarito.' : ''}</div>`;
      box.querySelectorAll('.q-op').forEach((b) => b.addEventListener('click', async () => {
        box.querySelectorAll('.q-op').forEach((x) => { x.disabled = true; });
        try {
          const r = await api('/public/degustacao/responder', { body: { curso_id: dCurso, questao_id: q.id, resposta: +b.dataset.i } });
          const ops = box.querySelectorAll('.q-op'); ops[r.gabarito].classList.add('certa'); if (!r.correta) b.classList.add('errada');
          box.querySelector('.q-gab').textContent = (r.correta ? 'Você acertou! ' : 'Você errou. ') + 'Gabarito: ' + 'ABCDE'[r.gabarito] + (r.comentario ? '\n' + r.comentario : '') + '\n\nNo plano anual são milhares de questões assim, com revisão espaçada e desempenho por assunto.';
          $('vdDemoCont').textContent = 'Essa foi a questão grátis de hoje. Volte amanhã para outra.';
        } catch (e) { box.querySelector('.q-gab').textContent = e.message; }
      }));
    } catch (e) { box.innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
  }
  document.querySelectorAll('[data-dc]').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('[data-dc]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); dCurso = b.dataset.dc; demo();
  }));

  /* ---------- 4) oferta ---------- */
  function carregar() {
    api('/public/venda/oferta' + qsAgora()).then(async (of) => {
      OF = of; desvio = Date.parse(of.agora) - Date.now();
      show('vdCarregando', false); show('vdTeste', !!of.teste);
      if (LINK) { try { PED = (await api('/public/venda/pedido?r=' + encodeURIComponent(LINK) + qsAgora('&'))).pedido; } catch (e) { PED = { erro: e.message }; } }
      if (of.fase === 'antes') { show('vdAntes', true); show('vdOferta', false); $('vdAntes').after($('vdDemo')); return; }
      show('vdAntes', false); show('vdOferta', true);
      document.querySelector('.vd-hero').after($('vdDemo'));
      desenhar();
    }).catch((e) => { $('vdCarregando').textContent = 'Não foi possível carregar a oferta agora. ' + e.message; });
  }

  function desenhar() {
    const of = OF, p = of.plano, pd = of.plano_depois, reserva = of.modo === 'reserva';
    const mensal = reais(pd.parcelaCentavos), ini = dataBR(of.acesso_inicio), cob = dataBR(of.cobranca_inicio);
    $('vdSelo').textContent = reserva ? `PRÉ-LANÇAMENTO · reservas até ${dataBR(of.termina_em)}, às 23h59` : 'Plano anual';
    $('vdPreco').innerHTML = reserva
      ? `<div class="vd-parc">12× de <strong>${reais(p.parcelaCentavos)}</strong></div>
         <div class="muted">no cartão, sem juros · total ${reais(p.totalCentavos)} · ou ${reais(p.pixCentavos)} à vista no Pix</div>
         <div class="vd-ancora"><strong>Reserva gratuita, sem cobrança agora e sem criar senha.</strong> A reserva garante esse preço: o link de pagamento chega por e-mail em ${cob} e vale até ${dataBR(of.reserva_pagar_ate)}, às 23h59.<br><strong>Sem reserva:</strong> 12× de ${mensal} (total ${reais(pd.totalCentavos)}).</div>`
      : `<div class="vd-parc">12× de <strong>${mensal}</strong></div><div class="muted">no cartão, sem juros · total ${reais(pd.totalCentavos)} · ou ${reais(pd.pixCentavos)} à vista no Pix</div>
         <div class="vd-ancora">Reservou no pré-lançamento? Use o link que enviamos para o seu e-mail: o seu preço de ${reais(p.parcelaCentavos)}/mês vale até ${dataBR(of.reserva_pagar_ate)}.</div>`;
    $('vdInicio').textContent = reserva ? 'Nada é cobrado agora. O acesso à plataforma é liberado só depois do pagamento.' : 'Acesso liberado na confirmação do pagamento.';
    $('vdCta').textContent = reserva ? 'Reservar meu preço' : 'Assinar o plano anual';
    $('vdCta').href = '#comprar';

    const f = of.fornecedor, falta = '<em class="vd-falta">a preencher antes da abertura</em>';
    const precoTxt = (x) => `Total ${reais(x.totalCentavos)}: no cartão, 12 parcelas de ${reais(x.parcelaCentavos)} sem juros; no Pix, ${reais(x.pixCentavos)} à vista.`;
    $('vdDl').innerHTML = [
      ['Fornecedor', f.nome ? esc(f.nome) + ' (responsável)' : falta],
      ['CPF/CNPJ', f.documento ? esc(f.documento) + ' <span class="muted small">— número completo na confirmação da reserva e no comprovante</span>' : falta],
      ['Endereço', f.endereco ? esc(f.endereco) + ' <span class="muted small">— endereço completo na confirmação da reserva e no comprovante, ou a pedido por contato@bizudoconcurseirox.com.br</span>' : falta],
      ['E-mail', `<a href="mailto:${of.emails.suporte}">${of.emails.suporte}</a> (suporte) · <a href="mailto:${of.emails.financeiro}">${of.emails.financeiro}</a> (financeiro)`],
      ['Serviço', 'Plataforma on-line de preparação para os concursos de Soldado PM SP e Guarda Civil Municipal de SP: questões, simulados, apostilas, aulas, cronograma e radar de editais. Plano anual. Sem garantia de aprovação.'],
      ['Preço', reserva ? `Pré-lançamento: ${precoTxt(p)} Reserva sem cobrança; pagamento de ${cob} a ${dataBR(of.reserva_pagar_ate)}.` : precoTxt(pd)],
      ['Acesso', `Liberado só depois do pagamento confirmado (a partir de ${cob}), pela conta criada no link que vai junto com o comprovante. Vale ${of.acesso_meses} meses a partir da liberação.`],
      ['Cancelamento', `Reserva: a qualquer momento antes do pagamento, sem custo, por <a href="mailto:${of.emails.financeiro}">${of.emails.financeiro}</a> ou pelo link do e-mail. Depois do pagamento: arrependimento de ${of.arrependimento_dias} dias corridos (art. 49 do CDC), com a data final exata no comprovante.`],
    ].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
    $('vdGarantia').innerHTML = `<strong>Reserva não é compra:</strong> reservar em dezembro não cobra nada, não cria senha e não obriga você a pagar. Cancele a qualquer momento antes do pagamento, sem custo, pelo <a href="mailto:${of.emails.financeiro}">${of.emails.financeiro}</a>. Se pagar em janeiro, vale o arrependimento do art. 49 do CDC: desistência em até 7 dias corridos do evento mais recente entre a confirmação do pagamento e a liberação do acesso — a data final exata vai no e-mail do comprovante. Reembolso integral, sem multa e sem desconto de taxas (cartão: estorno total; Pix: devolução pelo mesmo meio).`;
    $('faqAcesso').textContent = `Depois do pagamento confirmado: junto com o comprovante chega o link para criar a sua senha; criada a conta, o acesso é liberado e vale ${of.acesso_meses} meses. Antes disso, só a demonstração (1 questão grátis por dia).`;
    $('faqPagar').textContent = reserva
      ? `Agora você só reserva (nada é cobrado). Em ${cob} enviamos para o seu e-mail o link de pagamento: Pix ${reais(p.pixCentavos)} à vista (QR Code ou copia e cola) ou cartão em até 12× de ${reais(p.parcelaCentavos)} sem juros (total ${reais(p.totalCentavos)}), até ${dataBR(of.reserva_pagar_ate)}. Na fatura do cartão a compra aparece com um nome que identifica o Bizu do Concurseiro.`
      : `Pix ${reais(pd.pixCentavos)} à vista (QR Code ou copia e cola) ou cartão em até 12× de ${mensal} sem juros (total ${reais(pd.totalCentavos)}). Quem reservou no pré-lançamento paga ${reais(p.parcelaCentavos)}/mês até ${dataBR(of.reserva_pagar_ate)}, pelo link do e-mail.`;
    $('faqDesistir').textContent = `Antes de pagar: escreva para ${of.emails.financeiro} ou use o link do e-mail da reserva — sem custo. Depois de pagar: arrependimento em até 7 dias (data final no comprovante), em Minha conta → Desistir da compra ou pelo mesmo e-mail, com reembolso integral. Suporte: ${of.emails.suporte}.`;
    const pr = reserva || !of.cobranca_aberta ? p : pd;
    $('vdMPix').textContent = `Pix — ${reais(pr.pixCentavos)} à vista`;
    $('vdMCartao').textContent = `Cartão — 12× de ${reais(pr.parcelaCentavos)} sem juros (total ${reais(pr.totalCentavos)})`;
    show('vdMetodo', !reserva);
    $('fBotao').textContent = reserva ? 'Reservar minha vaga (sem cobrança)' : 'Ir para o pagamento';
    $('vdComprarTit').textContent = reserva ? 'Reservar' : 'Assinar';
    sumario();

    if (PED) { show('vdForm', false); show('vdFechado', false); meuPedido(PED); contagem(); return; }
    const aberto = of.checkout_aberto && !(SESSAO && SESSAO.acesso && !SESSAO.acesso.bloqueado);
    show('vdForm', aberto); show('vdFechado', !aberto); show('vdResultado', false);
    if (!aberto) $('vdFechado').innerHTML = SESSAO && SESSAO.acesso && !SESSAO.acesso.bloqueado ? 'Você já tem o plano anual. <a href="/">Ir para a área do aluno</a>'
      : reserva ? 'As reservas abrem em instantes. Enquanto isso, <a href="/#espera">entre na lista de espera</a> e avisamos você.'
        : !of.cobranca_aberta ? `A cobrança abre em ${cob}. <a href="/#espera">Entre na lista de espera</a> e avisamos você.`
          : 'As assinaturas abrem em instantes. <a href="/#espera">Entre na lista de espera</a> e avisamos você.';
    contagem();
  }

  // Página do link pessoal (?r=): reserva/pedido, pagar (a partir de 01/01) ou cancelar a reserva.
  function meuPedido(c) {
    const box = $('vdResultado'); show('vdResultado', true);
    if (c.erro) { box.innerHTML = `<p class="vd-status erro">${esc(c.erro)}</p>`; return; }
    // quem tem o link pessoal vê os dados completos do fornecedor
    if (c.fornecedor && c.fornecedor.documento) $('vdDl').insertAdjacentHTML('beforeend', `<dt>Fornecedor (completo)</dt><dd>${esc(c.fornecedor.nome)} · ${esc(c.fornecedor.documento)} · ${esc(c.fornecedor.endereco)}</dd>`);
    const pr = c.preco_atual || OF.plano;
    // o link é pessoal: para pagar ou cancelar, confirma-se o CPF da reserva (link vazado sozinho não basta)
    const lista = c.origem === 'lista_espera';
    // lista de espera (primeira vez): confirma o e-mail do registro e informa os dados do pagador
    const cpfBox = c.precisa_dados && c.pode_pagar
      ? `<div class="vd-cpfconf vd-lista"><label>E-mail da lista de espera<input id="vdLEmail" type="email" autocomplete="email" placeholder="o mesmo e-mail em que você recebeu este link"></label>
         <label>Nome completo<input id="vdLNome" autocomplete="name"></label>
         <label>CPF<input id="vdCpfConf" inputmode="numeric" autocomplete="off" placeholder="000.000.000-00"></label>
         <label>Celular com DDD<input id="vdLTel" inputmode="tel" autocomplete="tel"></label>
         <label class="vd-aceite"><input type="checkbox" id="vdLAceite"> Li e aceito os <a href="/termos.html" target="_blank" rel="noopener">Termos de uso e a Política de privacidade</a>.</label></div>`
      : (c.pode_pagar || c.pode_cancelar) ? `<label class="vd-cpfconf">Para continuar, confirme o CPF ${lista ? 'informado no pagamento' : 'da reserva'}<input id="vdCpfConf" inputmode="numeric" autocomplete="off" placeholder="000.000.000-00"></label>` : '';
    const cancelar = c.pode_cancelar ? '<div class="vd-acoes"><button class="btn" type="button" id="vdCancReserva">Cancelar a reserva</button></div><p class="small" id="vdResMsg" role="status"></p>' : '';
    if (c.status === 'pago' || c.status === 'reembolso_solicitado') {
      box.innerHTML = `<h3>Pagamento confirmado</h3><p>Plano anual até ${dataBR(c.acesso_fim)}. O link para criar a sua senha foi enviado junto com o comprovante, no e-mail ${esc(c.email)}. <a href="/">Ir para a tela de entrada</a></p>`; return;
    }
    if (c.status === 'cancelado' || c.status === 'reembolsado') { box.innerHTML = '<h3>Pedido cancelado</h3><p>Nada está em aberto neste pedido.</p>'; return; }
    if (!c.pode_pagar && lista) {
      box.innerHTML = `<h3>Preço exclusivo da lista de espera</h3><p>12× de <strong>${reais(pr.parcelaCentavos)}</strong> no cartão (total ${reais(pr.totalCentavos)}) ou <strong>${reais(pr.pixCentavos)}</strong> no Pix, até <strong>${dataBR(c.reserva_pagar_ate)}</strong>, às 23h59. O pagamento abre em ${dataBR(c.cobranca_inicio)}: volte por este mesmo link.</p>`;
    } else if (!c.pode_pagar) {
      box.innerHTML = `<h3>Olá, ${esc(c.nome.split(' ')[0])}! Sua vaga está reservada.</h3><p>Nada foi cobrado. A reserva garante só o preço: o acesso à plataforma é liberado depois do pagamento. A cobrança abre em <strong>${dataBR(c.cobranca_inicio)}</strong>: volte por este mesmo link e pague até <strong>${dataBR(c.reserva_pagar_ate)}</strong> para manter 12× de ${reais(OF.plano.parcelaCentavos)} (total ${reais(OF.plano.totalCentavos)}).</p>${cpfBox}${cancelar}`;
    } else {
      box.innerHTML = `<h3>Concluir o pagamento</h3>
        <p>${(c.origem === 'reserva' || lista) && Date.parse(c.reserva_pagar_ate) >= agora() ? `${lista ? 'Preço exclusivo da lista de espera' : 'Preço garantido da sua reserva'} até ${dataBR(c.reserva_pagar_ate)}:` : 'Valor do plano anual:'} 12× de <strong>${reais(pr.parcelaCentavos)}</strong> no cartão (total ${reais(pr.totalCentavos)}) ou <strong>${reais(pr.pixCentavos)}</strong> no Pix.</p>
        ${cpfBox}<div class="vd-acoes"><button class="btn btn-pri" type="button" data-pagar="pix">Pagar com Pix</button><button class="btn" type="button" data-pagar="cartao">Pagar com cartão (12×)</button></div>
        <p class="small" id="vdPagMsg" role="alert"></p>${cancelar}`;
      box.querySelectorAll('[data-pagar]').forEach((b) => b.addEventListener('click', async () => {
        $('vdPagMsg').textContent = 'Gerando a cobrança…';
        const v = (id) => ($(id) || {}).value || '';
        const corpo = { r: LINK, metodo: b.dataset.pagar, cpf: v('vdCpfConf') };
        if (c.precisa_dados) Object.assign(corpo, { email: v('vdLEmail'), nome: v('vdLNome'), telefone: v('vdLTel'), aceite: !!($('vdLAceite') || {}).checked });
        try { cobranca(await api('/public/venda/pagar' + qsAgora(), { body: corpo }), LINK); }
        catch (e) { $('vdPagMsg').textContent = e.message; }
      }));
    }
    const cc = $('vdCpfConf'); if (cc) cc.addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2'); });
    const cr = $('vdCancReserva');
    if (cr) cr.addEventListener('click', async () => {
      // confirmação na própria página (sem caixa do navegador): o primeiro clique pede confirmação
      if (cr.dataset.ok !== '1') { cr.dataset.ok = '1'; cr.textContent = 'Confirmar: cancelar a reserva'; $('vdResMsg').textContent = 'Nada foi cobrado; ao cancelar você perde o preço do pré-lançamento.'; return; }
      try { const r = await api('/public/venda/cancelar', { body: { r: LINK, cpf: ($('vdCpfConf') || {}).value || '' } }); box.innerHTML = `<h3>Reserva cancelada</h3><p>${esc(r.mensagem)}</p>`; }
      catch (e) { $('vdResMsg').textContent = e.message; }
    });
  }

  function sumario() {
    if (!OF) return;
    const reserva = OF.modo === 'reserva', met = (document.querySelector('input[name="metodo"]:checked') || {}).value || 'pix';
    const p = reserva || !OF.cobranca_aberta ? OF.plano : OF.plano_depois;
    $('vdSumario').innerHTML = `<strong>Resumo do contrato</strong><ul>
      <li>Plano anual PM SP Soldado + GCM SP — ${reserva ? `preço do pré-lançamento: 12× de ${reais(p.parcelaCentavos)} no cartão, sem juros (total ${reais(p.totalCentavos)}), ou ${reais(p.pixCentavos)} no Pix` : met === 'pix' ? `${reais(p.pixCentavos)} à vista no Pix` : `12× de ${reais(p.parcelaCentavos)} no cartão, sem juros (total ${reais(p.totalCentavos)})`}.</li>
      ${reserva ? `<li><strong>Reserva sem cobrança: garante só o preço.</strong> A cobrança abre em ${dataBR(OF.cobranca_inicio)}; pague até ${dataBR(OF.reserva_pagar_ate)} pelo link do e-mail. Se não pagar, a reserva perde o efeito, sem custo.</li>` : ''}
      <li>Acesso à plataforma só depois do pagamento confirmado (a partir de ${dataBR(OF.cobranca_inicio)}), válido até ${dataBR(OF.acesso_fim)}. A senha é criada pelo link que vai com o comprovante. Uso pessoal: a conta não pode ser compartilhada.</li>
      <li>Arrependimento em até 7 dias corridos da liberação do acesso, com devolução integral (${OF.emails.financeiro}).</li>
      <li>Sem garantia de aprovação. Suporte: ${OF.emails.suporte}.</li></ul>`;
  }
  document.querySelectorAll('input[name="metodo"]').forEach((r) => r.addEventListener('change', sumario));

  // Contagem regressiva até 31/12/2026 23h59 (horário de Brasília). Ao zerar, a página busca a oferta de novo.
  function contagem() {
    clearInterval(timer);
    const el = $('vdContagem');
    if (OF.fase !== 'prelancamento') { el.innerHTML = ''; el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    const fim = Date.parse(OF.termina_em) + 1000;
    const tick = () => {
      const s = Math.max(0, Math.floor((fim - agora()) / 1000));
      if (s <= 0) { clearInterval(timer); el.innerHTML = ''; setTimeout(carregar, 1200); return; }
      const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
      el.innerHTML = `<span class="muted small">Reservas terminam em</span> ${[[d, 'dias'], [h, 'h'], [m, 'min'], [x, 's']].map(([n, u]) => `<b>${String(n).padStart(2, '0')}</b><small>${u}</small>`).join(' ')}`;
    };
    tick(); timer = setInterval(tick, 1000);
  }

  const cpfMask = (v) => v.replace(/\D/g, '').slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  const telMask = (v) => { const d = v.replace(/\D/g, '').slice(0, 11); return d.length > 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length > 6 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : d; };
  $('fCpf').addEventListener('input', (e) => { e.target.value = cpfMask(e.target.value); });
  $('fTel').addEventListener('input', (e) => { e.target.value = telMask(e.target.value); });

  $('vdForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const m = $('fMsg'); m.textContent = '';
    const reserva = OF && OF.modo === 'reserva';
    if ($('fEmail').value.trim().toLowerCase() !== $('fEmail2').value.trim().toLowerCase()) { m.textContent = 'Os dois e-mails não são iguais. Confira a digitação.'; return; }
    if (!$('fAceite').checked) { m.textContent = `Para ${reserva ? 'reservar' : 'comprar'}, aceite os Termos de uso e a Política de privacidade.`; return; }
    const b = $('fBotao'), txt = b.textContent; b.disabled = true; b.textContent = reserva ? 'Reservando…' : 'Criando o pedido…';
    try {
      const r = await api('/public/venda/checkout' + qsAgora(), { body: {
        nome: $('fNome').value, email: $('fEmail').value, email2: $('fEmail2').value, cpf: $('fCpf').value, telefone: $('fTel').value,
        metodo: (document.querySelector('input[name="metodo"]:checked') || {}).value, aceite: true, marketing: $('fMkt').checked,
        site: $('fSite').value, dt: Date.now() - T0 } });
      if (r.reserva) {
        show('vdForm', false); show('vdResultado', true);
        $('vdResultado').innerHTML = `<h3>${r.ja_existia ? 'Você já tem uma reserva' : 'Reserva confirmada!'}</h3>
          ${r.ja_existia ? `<p class="vd-status">${esc(r.mensagem)}</p>` : ''}
          <div class="vd-status ok">${r.protocolo ? `<strong>Protocolo: ${esc(r.protocolo)}</strong><br>` : ''}
          Preço garantido: <strong>12× de ${reais(OF.plano.parcelaCentavos)}</strong> no cartão (total ${reais(OF.plano.totalCentavos)}) ou <strong>${reais(OF.plano.pixCentavos)}</strong> no Pix.<br>
          <strong>Nenhuma cobrança foi feita.</strong></div>
          <ul class="vd-passos"><li>Em <strong>${dataBR(r.cobranca_inicio)}</strong> enviamos o link de pagamento para o seu e-mail.</li><li>Você paga até <strong>${dataBR(r.pagar_ate)}, às 23h59</strong>, no preço garantido. Não pagou? A reserva expira, sem multa.</li><li>Pagamento confirmado: chega o comprovante com o link para criar a senha e acessar.</li></ul>
          ${r.fornecedor && r.fornecedor.documento ? `<p class="muted small"><strong>Fornecedor:</strong> ${esc(r.fornecedor.nome)} · ${esc(r.fornecedor.documento)} · ${esc(r.fornecedor.endereco)}</p>` : ''}
          <p class="muted small">Cancelar: <a href="mailto:${OF.emails.financeiro}">${OF.emails.financeiro}</a>, sem custo. Digitou o e-mail errado? Escreva para <a href="mailto:${OF.emails.suporte}">${OF.emails.suporte}</a> com o protocolo. Confira também a caixa de spam ou promoções.</p>`;
      } else cobranca(r, r.link);
    } catch (er) { m.textContent = er.message; b.disabled = false; b.textContent = txt; }
  });

  function cobranca(r, link) {
    show('vdForm', false); show('vdResultado', true);
    const box = $('vdResultado');
    if (r.pix) {
      box.innerHTML = `<h3>Pague com Pix para concluir</h3>
        ${r.pix.qr_base64 ? `<img class="vd-qr" alt="QR Code do Pix" src="data:image/png;base64,${r.pix.qr_base64}">` : ''}
        <label class="small">Pix copia e cola<textarea id="vdPixCc" readonly rows="3">${esc(r.pix.copia_cola)}</textarea></label>
        <button class="btn" type="button" id="vdCopiar">Copiar código</button>
        <p class="muted small">Valor: ${reais(r.valor_centavos)}${r.pix.expira_em ? ` · pague até ${dataBR(r.pix.expira_em)}, ${horaBR(r.pix.expira_em)}` : ''}.</p>
        <p class="vd-status" id="vdStatus">Aguardando a confirmação do pagamento…</p>`;
      $('vdCopiar').addEventListener('click', () => { const t = $('vdPixCc'); t.select(); if (navigator.clipboard) navigator.clipboard.writeText(t.value); $('vdCopiar').textContent = 'Copiado!'; });
    } else {
      // cartão: sempre mostra o valor das parcelas e o total antes de mandar para a página segura do pagamento
      const valor = r.metodo === 'cartao' && r.parcelas > 1 ? `Cartão de crédito: <strong>${r.parcelas}× de ${reais(r.parcela_centavos)}</strong> sem juros (total ${reais(r.valor_centavos)})` : `Valor: <strong>${reais(r.valor_centavos)}</strong>`;
      box.innerHTML = r.pagar_em
        ? `<h3>Pague com cartão para concluir</h3><p>${valor}.</p><p>Abrimos a página segura de pagamento. Se ela não abriu, <a href="${esc(r.pagar_em)}" target="_blank" rel="noopener">clique aqui para pagar</a>.</p><p class="vd-status" id="vdStatus">Aguardando a confirmação do pagamento…</p>`
        : `<h3>Pedido criado</h3><p>${valor}.</p>${OF && OF.teste ? '<p class="muted small">Ambiente de teste: o pagamento com cartão é simulado na Central → Vendas.</p>' : ''}<p class="vd-status" id="vdStatus">Aguardando a confirmação do pagamento…</p>`;
      if (r.pagar_em) window.open(r.pagar_em, '_blank', 'noopener');
    }
    if (link) acompanhar(link);
  }
  // O acesso só é liberado pela confirmação do gateway (webhook) — a página apenas acompanha pelo link do pedido.
  function acompanhar(link) {
    let n = 0;
    const t = setInterval(async () => {
      if (++n > 360) { clearInterval(t); return; }
      try {
        const p = (await api('/public/venda/pedido?r=' + encodeURIComponent(link) + qsAgora('&'))).pedido;
        const st = $('vdStatus'); if (!st) { clearInterval(t); return; }
        if (p.status === 'pago') {
          clearInterval(t);
          st.innerHTML = `<strong>Pagamento confirmado!</strong> Enviamos o comprovante para ${esc(p.email)}, com o link para criar a sua senha e entrar na plataforma.`;
          st.classList.add('ok');
        } else if (['recusado', 'expirado'].includes(p.status)) {
          clearInterval(t); st.textContent = 'O pagamento não foi aprovado. Nada foi liberado nem cobrado. Você pode tentar de novo pelo link que enviamos para o seu e-mail.'; st.classList.add('erro');
        }
      } catch (e) { /* segue tentando */ }
    }, 5000);
  }

  api('/session').then((s) => { SESSAO = s; painelConta(); if (OF && OF.fase !== 'antes') desenhar(); }).catch(() => {});
  demo();
  carregar();
})();
