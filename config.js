/* ==========================================================================
   Bizu do Concurseiro X — configuração pública do site (sem segredos).
   Tudo que é texto "de negócio" (contato, planos, preços) vive aqui, num só
   lugar, para a landing, os termos e a área do aluno lerem a mesma fonte.
   Preços definidos pelo dono em 07/12/2026:
   - Plano Anual (estreia): R$ 29/mês por 12 meses, ou R$ 340 à vista no Pix.
   - Plano Pós-Edital: R$ 49/mês por 4 meses, ou R$ 190 à vista no Pix.
   `preco` e `precoPix` são em centavos. O pagamento via Pix ainda depende
   da integração com um provedor de pagamento (a definir) — hoje o botão
   do plano leva ao cadastro; a cobrança é combinada após o cadastro.
   ========================================================================== */
window.BIZU_CONFIG = {
  // E-mail público de contato (também usado nos Termos).
  contatoEmail: 'bizudoconcurseirox@gmail.com',
  // Responsável legal: PENDENTE — preencher com nome/razão social e CNPJ
  // antes de abrir as vendas. Enquanto estiver como 'A DEFINIR', os Termos
  // exibem o aviso de que os dados serão publicados antes das vendas.
  responsavel: { nome: 'A DEFINIR', documento: 'CNPJ A DEFINIR' },

  // Planos: `preco` é a mensalidade em centavos; `precoPix` é o valor
  // à vista no Pix em centavos (quando existir, a landing mostra os dois).
  planos: [
    { id: 'anual', nome: 'Plano Anual — Estreia', descricao: 'Acesso completo por 12 meses: questões comentadas, apostilas, simulados, flashcards, cronograma, lei seca e redação.', preco: 2900, periodo: 'por mês (12 meses)', precoPix: 34000, periodoPix: 'à vista no Pix', destaque: true },
    { id: 'pos-edital', nome: 'Plano Pós-Edital', descricao: 'Para a reta final depois que o edital sai: 4 meses de acesso completo, com foco no que cai na prova.', preco: 4900, periodo: 'por mês (4 meses)', precoPix: 19000, periodoPix: 'à vista no Pix' },
  ],

  // Editais que o curso GCM Geral consolida (fonte: auditoria do site).
  gcmEditais: [
    { municipio: 'São Paulo (capital)', banca: 'VUNESP', questoes: 60, redacao: true, edital: '20/01/2026' },
    { municipio: 'Guarulhos', banca: 'IBAM', questoes: 40, redacao: false, edital: '2026' },
    { municipio: 'Diadema', banca: 'Instituto Mais', questoes: 50, redacao: true, edital: '2025' },
  ],
};
