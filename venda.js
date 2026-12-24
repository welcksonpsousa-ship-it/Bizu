/* Página do pré-lançamento. Preço, datas e regras vêm do servidor (/public/venda/oferta),
   a mesma fonte que a reserva e o pagamento usam — a página nunca mostra um valor que o servidor não cobraria.
   26/12–31/12/2026: RESERVA (e-mail e dados; nada é cobrado). A partir de 01/01/2027: PAGAMENTO. */
(function () {
  const API = '/api';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const reais = (c) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',');
  const dataBR = (iso) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const horaBR = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
  // Relógio simulado (só o servidor de teste aceita): /venda.html?agora=2026-12-31T23:59:50-03:00
  const agoraParam = new URLSearchParams(location.search).get('agora');
  let OF = null, desvio = 0, timer = null, MINHA = null;
  const agora = () => Date.now() + desvio;
  const qsAgora = () => (agoraParam ? '?agora=' + encodeURIComponent(OF ? new Date(agora()).toISOString() : agoraParam) : '');
  async function api(path, opts) {
    const o = Object.assign({ credentials: 'same-origin', headers: {} }, opts || {});
    if (o.body && typeof o.body !== 'string') { o.body = JSON.stringify(o.body); o.headers['Content-Type'] = 'application/json'; o.method = o.method || 'POST'; }
    const r = await fetch(API + path, o); const d = await r.json().catch(() => ({}));
    if (r.status >= 400 || d.error) { const e = new Error(d.message || 'Erro ' + r.status); e.status = r.status; throw e; }
    return d;
  }
  const show = (id, on) => $(id).classList.toggle('hidden', !on);

  api('/session').then(() => { $('pubEntrar').textContent = 'Área do aluno'; }).catch(() => {});
  api('/public/stats').then((s) => {
    $('vdNumeros').textContent = `${Number(s.questoes).toLocaleString('pt-BR')} questões publicadas, ${s.simulados} simulados e provas, ${s.apostilas} apostilas`;
  }).catch(() => {});

  function carregar() {
    api('/public/venda/oferta' + qsAgora()).then(async (of) => {
      OF = of; desvio = Date.parse(of.agora) - Date.now();
      show('vdCarregando', false); show('vdTeste', !!of.teste);
      if (of.fase === 'antes') { show('vdAntes', true); show('vdOferta', false); return; }
      // quem já reservou (logado) vê a própria reserva e, a partir de 01/01, o botão de pagar
      try { MINHA = await api('/venda/minhas-compras' + qsAgora()); } catch (e) { MINHA = null; }
      show('vdAntes', false); show('vdOferta', true); desenhar();
    }).catch((e) => { $('vdCarregando').textContent = 'Não foi possível carregar a oferta agora. ' + e.message; });
  }

  function desenhar() {
    const of = OF, p = of.plano, pd = of.plano_depois, reserva = of.modo === 'reserva';
    const mensal = reais(pd.parcelaCentavos), ini = dataBR(of.acesso_inicio), cob = dataBR(of.cobranca_inicio);
    $('vdSelo').textContent = reserva ? `PRÉ-LANÇAMENTO · reservas até ${dataBR(of.termina_em)}, às 23h59` : 'Plano anual';
    $('vdPreco').innerHTML = reserva
      ? `<div class="vd-parc">12× de <strong>${reais(p.parcelaCentavos)}</strong></div>
         <div class="muted">no cartão, sem juros · total ${reais(p.totalCentavos)} · ou ${reais(p.pixCentavos)} à vista no Pix</div>
         <div class="vd-ancora"><strong>Reserve agora, sem pagar nada.</strong> A cobrança abre em ${cob} e você garante esse preço pagando até ${dataBR(of.reserva_pagar_ate)}. Depois do pré-lançamento o plano sobe para <strong>${mensal}/mês</strong>.</div>`
      : `<div class="vd-parc">12× de <strong>${mensal}</strong></div><div class="muted">no cartão, sem juros · total ${reais(pd.totalCentavos)} · ou ${reais(pd.pixCentavos)} à vista no Pix</div>
         <div class="vd-ancora">Reservou no pré-lançamento? Entre na sua conta: o seu preço de ${reais(p.parcelaCentavos)}/mês vale até ${dataBR(of.reserva_pagar_ate)}.</div>`;
    $('vdInicio').textContent = reserva ? `Nada é cobrado agora. Acesso a partir de ${ini}, na confirmação do pagamento.` : 'Acesso liberado na confirmação do pagamento.';
    $('vdCta').textContent = reserva ? 'Reservar minha vaga' : 'Assinar o plano anual';
    $('vdCta').href = '#comprar';

    const f = of.fornecedor, falta = '<em class="vd-falta">a preencher antes da abertura</em>';
    const precoTxt = (x) => `Total ${reais(x.totalCentavos)}: no cartão, 12 parcelas de ${reais(x.parcelaCentavos)} sem juros; no Pix, ${reais(x.pixCentavos)} à vista.`;
    $('vdDl').innerHTML = [
      ['Fornecedor', f.nome ? esc(f.nome) : falta],
      ['CPF/CNPJ', f.documento ? esc(f.documento) : falta],
      ['Endereço', f.endereco ? esc(f.endereco) : falta],
      ['E-mail', `<a href="mailto:${of.emails.suporte}">${of.emails.suporte}</a> (suporte) · <a href="mailto:${of.emails.financeiro}">${of.emails.financeiro}</a> (financeiro)`],
      ['Serviço', 'Plataforma on-line de preparação para os concursos de Soldado PM SP e Guarda Civil Municipal de SP: questões, simulados, apostilas, aulas, cronograma e radar de editais. Plano anual. Sem garantia de aprovação.'],
      ['Preço', reserva ? `Pré-lançamento: ${precoTxt(p)} Reserva sem cobrança; pagamento de ${cob} a ${dataBR(of.reserva_pagar_ate)}.` : precoTxt(pd)],
      ['Acesso', `Liberado na confirmação do pagamento, a partir de ${ini}, válido até ${dataBR(of.acesso_fim)}, com o e-mail e a senha do cadastro.`],
      ['Arrependimento', `${of.arrependimento_dias} dias corridos da liberação do acesso (pagando em ${ini}, até ${dataBR(of.arrependimento_ate)}), por <a href="mailto:${of.emails.financeiro}">${of.emails.financeiro}</a> ou em Minha conta → Desistir da compra.`],
    ].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
    $('vdGarantia').innerHTML = `Direito de arrependimento (art. 49 do CDC): você pode desistir em até 7 dias corridos da liberação do acesso — pagando em ${ini}, até ${dataBR(of.arrependimento_ate)} —, sem justificar. Envie e-mail para <a href="mailto:${of.emails.financeiro}">${of.emails.financeiro}</a> ou cancele na área do aluno. Devolvemos integralmente os valores pagos, sem multa e sem desconto de taxas: no cartão, estorno total via administradora; no Pix, devolução pelo mesmo meio.${reserva ? ' Na reserva nada é cobrado: para desistir, basta não pagar ou cancelar a reserva nesta página.' : ''}`;
    $('faqAcesso').textContent = `O acesso é liberado assim que o pagamento é confirmado, a partir de ${ini}, com o e-mail e a senha que você criar, e vale até ${dataBR(of.acesso_fim)}.${reserva ? ' A reserva garante só o preço: o conteúdo da plataforma fica disponível depois do pagamento.' : ''}`;
    $('faqPagar').textContent = reserva
      ? `Agora você só reserva (nada é cobrado). A partir de ${cob}, entre com o seu e-mail e senha aqui nesta página e pague: Pix ${reais(p.pixCentavos)} à vista (QR Code ou copia e cola) ou cartão em até 12× de ${reais(p.parcelaCentavos)} sem juros (total ${reais(p.totalCentavos)}), até ${dataBR(of.reserva_pagar_ate)}. Na fatura do cartão a compra aparece com um nome que identifica o Bizu do Concurseiro.`
      : `Pix ${reais(pd.pixCentavos)} à vista (QR Code ou copia e cola) ou cartão em até 12× de ${mensal} sem juros (total ${reais(pd.totalCentavos)}). Quem reservou no pré-lançamento paga ${reais(p.parcelaCentavos)}/mês até ${dataBR(of.reserva_pagar_ate)}.`;
    $('faqDesistir').textContent = `Na reserva nada é cobrado: é só não pagar (ou cancelar a reserva nesta página). Depois de pagar, você pode desistir em até 7 dias corridos da liberação do acesso, sem justificar, em Minha conta → Desistir da compra ou pelo e-mail ${of.emails.financeiro}. Devolvemos o valor integral.`;
    const pr = reserva || !of.cobranca_aberta ? p : pd;
    $('vdMPix').textContent = `Pix — ${reais(pr.pixCentavos)} à vista`;
    $('vdMCartao').textContent = `Cartão — 12× de ${reais(pr.parcelaCentavos)} sem juros (total ${reais(pr.totalCentavos)})`;
    show('vdMetodo', !reserva);
    $('fBotao').textContent = reserva ? 'Reservar minha vaga (sem cobrança)' : 'Ir para o pagamento';
    $('vdComprarTit').textContent = reserva ? 'Reservar' : 'Assinar';
    sumario();

    // logado com reserva/pagamento em aberto: mostra a reserva e (a partir de 01/01) o pagamento pelo preço garantido
    const minha = (MINHA && MINHA.compras || []).find((c) => ['reservado', 'pendente', 'recusado', 'expirado', 'pago', 'reembolso_solicitado'].includes(c.status));
    if (minha) { show('vdForm', false); show('vdFechado', false); minhaCompra(minha); contagem(); return; }
    const aberto = of.checkout_aberto;
    show('vdForm', aberto); show('vdFechado', !aberto); show('vdResultado', false);
    if (!aberto) $('vdFechado').innerHTML = reserva
      ? 'As reservas abrem em instantes. Enquanto isso, <a href="/#espera">entre na lista de espera</a> e avisamos você.'
      : !of.cobranca_aberta ? `A cobrança abre em ${cob}. <a href="/#espera">Entre na lista de espera</a> e avisamos você.`
        : 'As assinaturas abrem em instantes. <a href="/#espera">Entre na lista de espera</a> e avisamos você.';
    contagem();
  }

  async function sair(e) { if (e) e.preventDefault(); try { await api('/logout', { method: 'POST' }); } catch (er) { /* segue */ } location.href = '/venda.html' + (agoraParam ? '?agora=' + encodeURIComponent(agoraParam) : ''); }
  // Barra de ações de quem reservou (não entra na área do aluno até pagar): cancelar a reserva e sair.
  const acoesReserva = (c) => `<div class="vd-acoes">${c.status === 'reservado' ? '<button class="btn" type="button" id="vdCancReserva">Cancelar a reserva</button>' : ''}<button class="btn" type="button" id="vdSair">Sair</button></div><p class="small" id="vdResMsg" role="status"></p>`;
  function ligarAcoesReserva() {
    const s = $('vdSair'); if (s) s.addEventListener('click', sair);
    const cr = $('vdCancReserva');
    if (cr) cr.addEventListener('click', async () => {
      // confirmação na própria página (sem caixa do navegador): o primeiro clique pede confirmação
      if (cr.dataset.ok !== '1') { cr.dataset.ok = '1'; cr.textContent = 'Confirmar: cancelar a reserva'; $('vdResMsg').textContent = 'Nada foi cobrado; ao cancelar você perde o preço do pré-lançamento.'; return; }
      try { const r = await api('/venda/cancelar-reserva', { body: {} }); $('vdResMsg').textContent = r.mensagem; setTimeout(() => location.reload(), 1500); }
      catch (e) { $('vdResMsg').textContent = e.message; }
    });
  }
  function minhaCompra(c) {
    const box = $('vdResultado'); show('vdResultado', true);
    const pr = c.preco_atual || OF.plano;
    if (!['pago', 'reembolso_solicitado'].includes(c.status)) { const b = $('pubEntrar'); b.textContent = 'Sair'; b.href = '#'; b.onclick = sair; }
    if (c.status === 'pago' || c.status === 'reembolso_solicitado') {
      box.innerHTML = `<h3>Você já tem o plano anual</h3><p>Acesso até ${dataBR(c.acesso_fim)}. <a href="/">Ir para a área do aluno</a></p>`; return;
    }
    if (!c.pode_pagar) {
      box.innerHTML = `<h3>Sua vaga está reservada</h3><p>Nada foi cobrado. A reserva garante só o preço: o conteúdo da plataforma fica disponível depois do pagamento. A cobrança abre em <strong>${dataBR(MINHA.cobranca_inicio)}</strong>: volte a esta página e pague até <strong>${dataBR(MINHA.reserva_pagar_ate)}</strong> para manter 12× de ${reais(OF.plano.parcelaCentavos)} (total ${reais(OF.plano.totalCentavos)}).</p>${acoesReserva(c)}`;
      ligarAcoesReserva(); return;
    }
    box.innerHTML = `<h3>Concluir o pagamento</h3>
      <p>${c.preco_garantido && Date.parse(MINHA.reserva_pagar_ate) >= agora() ? `Preço garantido da sua reserva até ${dataBR(MINHA.reserva_pagar_ate)}:` : 'Valor do plano anual:'} 12× de <strong>${reais(pr.parcelaCentavos)}</strong> no cartão (total ${reais(pr.totalCentavos)}) ou <strong>${reais(pr.pixCentavos)}</strong> no Pix.</p>
      <div class="vd-acoes"><button class="btn btn-pri" type="button" data-pagar="pix">Pagar com Pix</button><button class="btn" type="button" data-pagar="cartao">Pagar com cartão (12×)</button></div>
      <p class="small" id="vdPagMsg" role="alert"></p>${acoesReserva(c)}`;
    ligarAcoesReserva();
    box.querySelectorAll('[data-pagar]').forEach((b) => b.addEventListener('click', async () => {
      $('vdPagMsg').textContent = 'Gerando a cobrança…';
      try { cobranca(await api('/venda/pagar' + qsAgora(), { body: { metodo: b.dataset.pagar } })); }
      catch (e) { $('vdPagMsg').textContent = e.message; }
    }));
  }

  function sumario() {
    if (!OF) return;
    const reserva = OF.modo === 'reserva', met = (document.querySelector('input[name="metodo"]:checked') || {}).value || 'pix';
    const p = reserva || !OF.cobranca_aberta ? OF.plano : OF.plano_depois;
    $('vdSumario').innerHTML = `<strong>Resumo do contrato</strong><ul>
      <li>Plano anual PM SP Soldado + GCM SP — ${reserva ? `preço do pré-lançamento: 12× de ${reais(p.parcelaCentavos)} no cartão, sem juros (total ${reais(p.totalCentavos)}), ou ${reais(p.pixCentavos)} no Pix` : met === 'pix' ? `${reais(p.pixCentavos)} à vista no Pix` : `12× de ${reais(p.parcelaCentavos)} no cartão, sem juros (total ${reais(p.totalCentavos)})`}.</li>
      ${reserva ? `<li><strong>Reserva sem cobrança.</strong> A cobrança abre em ${dataBR(OF.cobranca_inicio)}; pague até ${dataBR(OF.reserva_pagar_ate)} para manter o preço. Se não pagar, a reserva perde o efeito, sem custo.</li>` : ''}
      <li>Acesso liberado na confirmação do pagamento (a partir de ${dataBR(OF.acesso_inicio)}), válido até ${dataBR(OF.acesso_fim)}. Uso pessoal: a conta não pode ser compartilhada.</li>
      <li>Arrependimento em até 7 dias corridos da liberação do acesso, com devolução integral (${OF.emails.financeiro}).</li>
      <li>Sem garantia de aprovação. Suporte: ${OF.emails.suporte}.</li></ul>`;
  }
  document.querySelectorAll('input[name="metodo"]').forEach((r) => r.addEventListener('change', sumario));

  // Contagem regressiva até 31/12/2026 23h59 (horário de Brasília). Ao zerar, a página busca a oferta de novo
  // e o servidor já devolve as condições novas (a virada vale também no servidor, que recusa o preço antigo).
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
    if ($('fSenha').value !== $('fSenha2').value) { m.textContent = 'As senhas não conferem.'; return; }
    if (!$('fAceite').checked) { m.textContent = `Para ${reserva ? 'reservar' : 'comprar'}, aceite os Termos de uso e a Política de privacidade.`; return; }
    const b = $('fBotao'), txt = b.textContent; b.disabled = true; b.textContent = reserva ? 'Reservando…' : 'Criando o pedido…';
    try {
      const r = await api('/public/venda/checkout' + qsAgora(), { body: {
        nome: $('fNome').value, email: $('fEmail').value, cpf: $('fCpf').value, telefone: $('fTel').value,
        senha: $('fSenha').value, metodo: (document.querySelector('input[name="metodo"]:checked') || {}).value, aceite: true } });
      if (r.reserva) {
        show('vdForm', false); show('vdResultado', true);
        $('vdResultado').innerHTML = `<h3>Reserva confirmada!</h3><p class="vd-status ok">Nada foi cobrado. A cobrança abre em <strong>${dataBR(r.cobranca_inicio)}</strong>: volte a esta página, entre com o seu e-mail e senha e pague até <strong>${dataBR(r.pagar_ate)}</strong> para manter o preço do pré-lançamento. A reserva garante só o preço: o conteúdo da plataforma fica disponível depois do pagamento. Enviamos os detalhes para o seu e-mail.</p>`;
        $('pubEntrar').textContent = 'Sair'; $('pubEntrar').href = '#'; $('pubEntrar').onclick = sair;
      } else cobranca(r);
    } catch (er) { m.textContent = er.message; b.disabled = false; b.textContent = txt; }
  });

  function cobranca(r) {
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
    } else if (r.pagar_em) {
      box.innerHTML = `<h3>Quase lá!</h3><p>Abrimos a página segura de pagamento. Se ela não abriu, <a href="${esc(r.pagar_em)}" target="_blank" rel="noopener">clique aqui para pagar</a>.</p><p class="vd-status" id="vdStatus">Aguardando a confirmação do pagamento…</p>`;
      window.open(r.pagar_em, '_blank', 'noopener');
    } else {
      box.innerHTML = `<h3>Pedido criado</h3><p class="vd-status" id="vdStatus">Aguardando a confirmação do pagamento…</p>`;
    }
    acompanhar(r.pedido);
  }
  // O acesso só é liberado pela confirmação do gateway (webhook) — a página apenas acompanha.
  function acompanhar(id) {
    let n = 0;
    const t = setInterval(async () => {
      if (++n > 360) { clearInterval(t); return; }
      try {
        const d = await api('/venda/minhas-compras' + qsAgora());
        const p = (d.compras || []).find((c) => c.id === id); if (!p) return;
        const st = $('vdStatus'); if (!st) { clearInterval(t); return; }
        if (p.status === 'pago') {
          clearInterval(t);
          st.innerHTML = `<strong>Pagamento confirmado!</strong> ${p.acesso_inicio && Date.parse(p.acesso_inicio) > agora() ? `Seu acesso libera em ${dataBR(p.acesso_inicio)}.` : 'Seu acesso está liberado.'} Enviamos a confirmação para o seu e-mail. <a href="/">Ir para a área do aluno</a>`;
          st.classList.add('ok');
        } else if (['recusado', 'expirado'].includes(p.status)) {
          clearInterval(t); st.textContent = 'O pagamento não foi aprovado. Nada foi liberado nem cobrado. Você pode tentar de novo recarregando a página.'; st.classList.add('erro');
        }
      } catch (e) { /* segue tentando */ }
    }, 5000);
  }

  carregar();
})();
