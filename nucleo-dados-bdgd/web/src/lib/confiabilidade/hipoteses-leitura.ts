import type { Associacao, Fatores, Hipotese, Indicador } from "./tipos";

/** NUC-31: interpretação de resultados, sem recalcular nem alterar as hipóteses do produto. */
type Definicao = { alvo: Indicador | null; variavel: string | null; veredito: Hipotese["veredito"]; conclusao: string };
const DEFINICOES: Record<string, Definicao> = {
  H1: { alvo: "dec", variavel: "km_mt_por_mil_uc", veredito: "INCONCLUSIVA",
    conclusao: "A comparação simples sugere DEC maior onde há mais rede de média tensão por consumidor. Ao considerar diferenças de contexto, porém, o resultado perde precisão. Não é possível confirmar a hipótese." },
  H2: { alvo: "dec", variavel: "km_mt_por_alim", veredito: "COMPATIVEL",
    conclusao: "Conjuntos com alimentadores mais extensos tenderam a registrar maior duração de interrupções (DEC), inclusive após considerar o contexto e comparar conjuntos dentro das distribuidoras. Isso não prova que a extensão seja a causa." },
  H3: { alvo: "fec", variavel: "uc_por_alim", veredito: "INCONCLUSIVA",
    conclusao: "Os resultados não mostram um padrão consistente entre a quantidade de consumidores por alimentador e a frequência das interrupções (FEC): as análises ajustada e dentro das distribuidoras divergem, e o comportamento muda entre anos." },
  H4: { alvo: "dec", variavel: "uc_por_trafo", veredito: "INCONCLUSIVA",
    conclusao: "A relação entre consumidores e transformadores aparece associada ao DEC na comparação simples, mas não ficou suficientemente clara após considerar o contexto. Não há base para uma conclusão firme." },
  H5: { alvo: "dec", variavel: "sec_por_100km", veredito: "INCONCLUSIVA",
    conclusao: "Conjuntos com mais pontos de seccionamento por extensão de rede apresentaram DEC menor na comparação simples. Após considerar o contexto, a incerteza é grande e a hipótese permanece inconclusiva." },
  H5b: { alvo: "dec", variavel: "relig_por_100km", veredito: "INCONCLUSIVA",
    conclusao: "Na comparação simples, mais religadores por extensão de rede aparecem associados a menor DEC. A análise ajustada, porém, não confirma um padrão suficientemente consistente." },
  H6a: { alvo: "dec", variavel: "uc_por_km2", veredito: "COMPATIVEL",
    conclusao: "Conjuntos com maior densidade de consumidores tenderam a apresentar menor duração de interrupções (DEC). A associação permaneceu após os ajustes do estudo, mas não demonstra uma relação causal." },
  H6b: { alvo: "dec", variavel: "pct_uc_rural", veredito: "COMPATIVEL",
    conclusao: "Conjuntos com maior participação de consumidores não urbanos tenderam a apresentar maior DEC. A associação persistiu na análise ajustada, sem demonstrar que a localização seja, por si só, a causa." },
  H7: { alvo: null, variavel: null, veredito: "INCONCLUSIVA",
    conclusao: "Os dados de 2022 a 2025 não permitem concluir se mudanças anteriores na infraestrutura se relacionam de modo consistente com alterações posteriores do DEC ou FEC. A série temporal é curta e há limitações cadastrais." },
};

export const ROTULOS_VEREDITO: Record<Hipotese["veredito"], string> = {
  COMPATIVEL: "Evidência compatível",
  NAO_SUSTENTADA: "Hipótese não sustentada",
  INCONCLUSIVA: "Resultado inconclusivo",
  SEM_DADOS: "Dados insuficientes",
};
function resumoGenerico(v: Hipotese["veredito"]): string {
  switch (v) {
    case "COMPATIVEL": return "Os resultados são compatíveis com a hipótese segundo os critérios do estudo, mas não demonstram causa e efeito.";
    case "NAO_SUSTENTADA": return "Os resultados não sustentam a hipótese pelos critérios do estudo. Isso não prova ausência de relação.";
    case "INCONCLUSIVA": return "Os resultados não são suficientemente consistentes para confirmar ou afastar a hipótese.";
    case "SEM_DADOS": return "A amostra não permite avaliar esta hipótese com os critérios estabelecidos.";
  }
}
export function formatarPBruto(p: number | null | undefined): string {
  if (p === null || p === undefined || !Number.isFinite(p) || p < 0 || p > 1) return "Não disponível";
  if (p === 0) return "Muito pequeno; registrado como 0 por limite de precisão (não significa probabilidade zero)";
  return p < 0.0001 ? p.toExponential(2).replace(".", ",") : p.toLocaleString("pt-BR", { maximumSignificantDigits: 3 });
}
export interface LeituraHipotese {
  conclusao: string; rotulo: string; associacao: Associacao | null; alvo: Indicador | null;
  metodo: string; regra: string; decisaoH0: string;
}
export function interpretarHipotese(h: Hipotese, fatores: Fatores): LeituraHipotese {
  const def = DEFINICOES[h.id];
  const alvo = def?.alvo ?? null;
  const associacao = alvo && def?.variavel
    ? fatores.alvos.find((a) => a.alvo === alvo)?.associacoes.find((a) => a.variavel === def.variavel) ?? null
    : null;
  const h7 = h.id === "H7";
  return {
    conclusao: def && def.veredito === h.veredito ? def.conclusao : resumoGenerico(h.veredito),
    rotulo: ROTULOS_VEREDITO[h.veredito], associacao, alvo,
    metodo: h7
      ? "Comparação da mudança da infraestrutura de 2022 a 2023 com a mudança posterior do DEC/FEC de 2023 a 2025 no mesmo conjunto. Correlação de postos (Spearman), intervalos de 95% por reamostragem das distribuidoras; conjuntos reconfigurados excluídos."
      : "Correlação de Spearman bruta, correlação parcial após ajuste por porte, densidade, ruralidade e consumo por consumidor, e correlação dos desvios dentro da distribuidora-ano. Intervalos de confiança de 95% por reamostragem de distribuidoras inteiras (300 réplicas).",
    regra: h7
      ? "Para variações defasadas, há uma regra própria: poucas origens temporais e mudanças de cadastro limitam qualquer conclusão sobre precedência."
      : "O veredito depende das correlações parcial e dentro da distribuidora, dos seus intervalos de 95% e do sinal esperado. Compatível exige intervalos sem zero e o sinal esperado. Este conjunto de regras não é um teste-p único.",
    decisaoH0: "Decisão formal de rejeitar ou não a hipótese nula para o critério composto: não disponível. O valor-p da correlação bruta não é o valor-p dessa hipótese ajustada: nenhum valor-p foi calculado para o critério composto.",
  };
}
