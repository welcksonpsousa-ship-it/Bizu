/* ==========================================================================
   Bizu do Concurseiro X — configuração pública do site (sem segredos).
   Tudo que é texto "de negócio" (contato, planos, preços) vive aqui, num só
   lugar, para a landing, os termos e a área do aluno lerem a mesma fonte.
   Preços: o dono do site ainda NÃO escolheu o preço (opções em estudo:
   R$ 47 cronograma avulso, R$ 147 acesso completo, R$ 49,90/mês assinatura).
   Enquanto o preço não for definido, `preco` fica como 'PRECO_A_DEFINIR'
   e o site mostra "Preço a definir" + lista de espera, nunca um valor.
   ========================================================================== */
window.BIZU_CONFIG = {
  // E-mail público de contato (também usado nos Termos).
  contatoEmail: 'bizudoconcurseirox@gmail.com',
  // Responsável legal: PENDENTE — preencher com nome/razão social e CNPJ
  // antes de abrir as vendas. Enquanto estiver como 'A DEFINIR', os Termos
  // exibem o aviso de que os dados serão publicados antes das vendas.
  responsavel: { nome: 'A DEFINIR', documento: 'CNPJ A DEFINIR' },

  // Planos: `preco` em centavos quando definido; 'PRECO_A_DEFINIR' enquanto
  // o dono não escolher. `precoSugerido` é só referência interna da pesquisa
  // de mercado e NUNCA deve ser exibido como preço.
  planos: [
    { id: 'cronograma', nome: 'Cronograma', descricao: 'Plano de 14 dias guiado pelo edital, com simulado no sábado e redação no domingo.', preco: 'PRECO_A_DEFINIR', precoSugerido: 4700, periodo: 'pagamento único' },
    { id: 'completo', nome: 'Acesso completo', descricao: 'Tudo da plataforma: questões comentadas, apostilas, simulados, flashcards, cronograma, lei seca e redação.', preco: 'PRECO_A_DEFINIR', precoSugerido: 14700, periodo: 'pagamento único', destaque: true },
    { id: 'assinatura', nome: 'Assinatura mensal', descricao: 'Acesso completo renovado todo mês; cancele quando quiser.', preco: 'PRECO_A_DEFINIR', precoSugerido: 4990, periodo: 'por mês' },
  ],

  // Editais que o curso GCM Geral consolida (fonte: auditoria do site).
  gcmEditais: [
    { municipio: 'São Paulo (capital)', banca: 'VUNESP', questoes: 60, redacao: true, edital: '20/01/2026' },
    { municipio: 'Guarulhos', banca: 'IBAM', questoes: 40, redacao: false, edital: '2026' },
    { municipio: 'Diadema', banca: 'Instituto Mais', questoes: 50, redacao: true, edital: '2025' },
  ],
};
