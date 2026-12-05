"use client";
import { useClusters } from "@/lib/confiabilidade/clusters";
import { useRecurso } from "@/lib/confiabilidade/dados";
import s from "./conf.module.css";

/* Metodologia dos grupos comparáveis, benchmarking, hipóteses e incerteza (NUC-39 a 45). Todos os números vêm dos produtos
 * publicados (clusters.json, hipoteses.json, validacao.json); nenhum valor é escrito à mão. */
type Q = { p5?: number; p10?: number; p50?: number; p90?: number; p0?: number; n: number };
interface Validacao {
  fontes_aneel: { indicadores: { sha256: string }; limites: { sha256: string }; baixado_em: string | null; gerado_pela_aneel_em: string };
  reconciliacao: { tolerancia: number; divergencias: number; max_dif_abs: number | null; por_ano: Record<string, { conjuntos: number; dec_ok: number; fec_ok: number; limites_ok: number; sem_limite: number }> };
  reproducao: { atribuicoes: number; identicas: number };
  estabilidade: {
    bootstrap: { reamostras: number; ari: Q; jaccard_por_grupo: Record<string, Q> }; subamostra_80: { ari: Q }; sementes: Q; especificacao: Record<string, number>;
    ano_de_treino: Record<string, { conjuntos: number; ari_treino_proprio_vs_centros_2024: number }>; transicoes: Record<string, { pares: number; mudou: number; fracao_mudou: number | null }>;
    distribuidora_fora: { ari_min: number; concordancia_min: number; testes: number }; grupo_economico_fora: { ari_min: number; concordancia_min: number; testes: number };
  };
  separacao: { silhueta_global: number; fronteira_margem_menor_10pct: number; por_grupo: Record<string, { conjuntos: number; silhueta_media: number; silhueta_negativa: number; fronteira_margem_menor_10pct: number }> };
  cadastral: { todos: { pares: number; uc_mais_10pct: number; uc_mais_30pct: number; km_mt_mais_10pct: number; nome_mudou: number; agente_mudou: number; grupo_mudou: number }; codigos_aneel_so_2024: number; codigos_aneel_so_2025: number };
  evolucao: { vinculos: number; periodo_completo: number; identidade_consistente: number; primeiro_sugerido: number; primeiro_risco_regressao_media: number };
}
interface Hip { versao: string; bootstrap: number; comparacoes: number; vereditos: Record<string, number>; interacoes?: Array<{ hipotese: string; p: number | null; q_bh?: number | null }>; h7_por_grupo?: Array<{ grupo: number; veredito: string }> }

const n = (v: number | undefined | null, d = 0) => (v === null || v === undefined ? "N/D" : v.toLocaleString("pt-BR", { maximumFractionDigits: d, minimumFractionDigits: d }));
const pc = (v: number | undefined | null) => (v === null || v === undefined ? "N/D" : `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const ROT_ESPEC: Record<string, string> = {
  sem_uc: "sem consumidores", sem_km_mt: "sem rede MT", sem_uc_por_km2: "sem densidade", sem_pct_uc_rural: "sem parcela não urbana",
  escala_padrao_media_dp: "escala média/desvio-padrão", mais_km_mt_por_alim: "com rede MT por alimentador", k_4: "k = 4", k_6: "k = 6",
};

export function MetodologiaGrupos() {
  const cl = useClusters();
  const va = useRecurso<Validacao>("clusters/validacao.json");
  const hp = useRecurso<Hip>("clusters/hipoteses.json");
  const p = cl.dados, v = va.dados, h = hp.dados;
  if (!p) return null;
  const m = p.metodo;
  const k5 = m.selecao_k.find((t) => t.k === m.k);
  return (
    <>
      <h3 id="conf-met-elegibilidade">Elegibilidade e exclusões dos grupos</h3>
      <ul>
        <li>Contexto (para entrar num grupo): consumidores, rede MT, densidade e parcela não urbana da BDGD do ano, todos com valor; consumidores e rede MT acima de zero; consumidores da ANEEL e da BDGD com diferença de até 15%.</li>
        <li>Desfecho (para entrar em rankings, posições, referências e nas medianas e quartis de DEC, FEC e limites de cada grupo): DEC e FEC com 12 meses apurados e limites publicados no ano. Apuração parcial fica fora, com N/D nas razões ÷ limite; o perfil físico do grupo usa todos os membros.</li>
        <li>Evolução 2024→2025: se um lado tem apuração parcial, contexto ausente ou variação cadastral em algum dos anos, os valores continuam visíveis, mas a variação Δ desse lado fica N/D na tela e no CSV. Quando o B não tem DEC/FEC completos em 2022–2023, o risco de regressão à média não pode ser avaliado.</li>
        <li>Cobertura em {p.anos[p.anos.length - 1]}: {n(p.cobertura[String(p.anos[p.anos.length - 1])]?.conjuntos)} conjuntos, {n(p.cobertura[String(p.anos[p.anos.length - 1])]?.contexto)} com contexto, {n(p.cobertura[String(p.anos[p.anos.length - 1])]?.desfecho)} com desfecho completo e {n(p.cobertura[String(p.anos[p.anos.length - 1])]?.ambos)} com os dois.
          {" "}Principais motivos: {Object.entries(p.cobertura[String(p.anos[p.anos.length - 1])]?.exclusoes ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k_, x]) => `${k_} (${n(x)})`).join("; ")}.</li>
      </ul>

      <h3 id="conf-met-grupos">Grupos de contexto: algoritmo e parâmetros</h3>
      <ul>
        <li>Variáveis: {m.features.join(", ")} (log1p nas contagens e densidade; parcela não urbana linear), escala robusta (mediana e intervalo interquartil) de {p.ano_referencia}. DEC, FEC e limites não entram.</li>
        <li>{m.algoritmo}, k = {m.k}, semente {m.semente}. Treino em {p.ano_referencia}; os demais anos são atribuídos aos mesmos centros, para que desfechos posteriores não formem os grupos.</li>
        <li>Escolha de k (4 a 10): aprovado só com menor grupo ≥ {m.min_conjuntos} conjuntos, ≥ {m.min_distribuidoras} distribuidoras por grupo, ARI mediano ≥ {n(m.ari_min, 2)} e P10 ≥ {n(m.ari_p10_min, 2)}; entre os aprovados, maior silhueta. k = {m.k}: silhueta {n(k5?.silhueta, 3)}, ARI mediano {n(k5?.ari_mediano, 3)}.</li>
        <li>Atípico: distância ao centro mais próximo acima do percentil {m.percentil_atipico} do treino (corte {n(m.corte_atipico, 3)}). Fica fora dos grupos e das referências.</li>
      </ul>

      <h3 id="conf-met-interpretacao">Como ler os grupos</h3>
      <ul>
        <li>Grupo = contexto operacional parecido. Não é nível de desempenho: nenhum grupo é melhor ou pior.</li>
        <li>A separação é moderada (silhueta {n(v?.separacao.silhueta_global ?? k5?.silhueta, 2)}): há conjuntos de fronteira e grupos heterogêneos por dentro. Os grupos não são homogêneos.</li>
        <li>Mudar os eixos X, Y ou Z do gráfico não muda os grupos.</li>
      </ul>

      <h3 id="conf-met-benchmarking">Referências de excelência e de evolução</h3>
      <ul>
        <li><b>Excelência</b> (um conjunto real por grupo): 12 meses e limites em 2024 e 2025; abaixo dos limites de DEC e FEC nos dois anos; sem alerta cadastral; escore = média dos percentis no grupo de DEC ÷ limite e FEC ÷ limite em 2024 e 2025. Valor oficial igual a zero é mantido e sinalizado; a alternativa sem zero é publicada como sensibilidade (decisão no parecer regulatório).</li>
        <li><b>Evolução</b> (conjunto real que melhorou de 2024 para 2025): {p.regras_evolucao}</li>
        <li>As mudanças de infraestrutura mostradas entre 2024 e 2025 são observadas na BDGD e podem refletir obras ou atualização cadastral. Não são prova de causa.</li>
      </ul>

      <h3 id="conf-met-hipoteses">Hipóteses e modelos</h3>
      <ul>
        <li>Efeito ajustado = correlação parcial de postos, controlando o contexto; IC 95% e p por bootstrap de distribuidoras inteiras ({h ? n(h.bootstrap) : "N/D"} réplicas): conjunto-anos da mesma empresa são reamostrados juntos.</li>
        <li>Múltiplas comparações: q de Benjamini–Hochberg sobre {h ? n(h.comparacoes) : "N/D"} hipóteses × grupos. O p do Spearman bruto aparece só como dado descritivo.</li>
        <li>“Não sustentada” exige efeito significativo no sentido contrário ou equivalência: os IC 95% do efeito ajustado e do efeito dentro da distribuidora inteiros dentro de ±0,10. Estimativa pequena com intervalo largo é inconclusiva, não ausência de efeito.</li>
        <li>Diferença entre grupos: teste de Wald da igualdade dos efeitos (covariância por bootstrap conjunto). Variações no tempo (H7): mudanças de 2022→2023 × variação de 2023→2025, também por grupo.</li>
        {h && <li>Resultado: {Object.entries(h.vereditos).map(([k_, x]) => `${({ COMPATIVEL: "compatível", INCONCLUSIVA: "inconclusiva", NAO_SUSTENTADA: "não sustentada", AMOSTRA_INSUFICIENTE: "não testada", SEM_DADOS: "sem dados" } as Record<string, string>)[k_] ?? k_} ${x}`).join(", ")}; interações com q &lt; 0,05: {(h.interacoes ?? []).filter((i) => (i.q_bh ?? 1) < 0.05).map((i) => i.hipotese).join(", ") || "nenhuma"}.</li>}
      </ul>

      <h3 id="conf-met-incerteza">Validação e incerteza</h3>
      {!v ? <p>Validação ainda não publicada.</p> : <>
        <ul>
          <li>Reconciliação com o arquivo bruto da ANEEL (gerado em {v.fontes_aneel.gerado_pela_aneel_em}, SHA-256 {v.fontes_aneel.indicadores.sha256.slice(0, 12)}…): {v.reconciliacao.divergencias === 0 ? "nenhuma divergência" : `${n(v.reconciliacao.divergencias)} divergências`} em DEC, FEC, meses apurados e limites de {Object.values(v.reconciliacao.por_ano).reduce((a, x) => a + x.conjuntos, 0).toLocaleString("pt-BR")} conjunto-anos (diferença máxima {n(v.reconciliacao.max_dif_abs, 2)}).</li>
          <li>Reprodução independente do agrupamento: {n(v.reproducao.identicas)} de {n(v.reproducao.atribuicoes)} atribuições idênticas.</li>
          <li>Transições do mesmo conjunto entre anos: {Object.entries(v.estabilidade.transicoes).map(([k_, t]) => `${k_.replace("->", "→")} ${pc(t.fracao_mudou)}`).join("; ")}.</li>
          <li>Risco cadastral 2024→2025: {pc(v.cadastral.todos.uc_mais_10pct)} dos conjuntos variaram mais de 10% em consumidores; {n(v.cadastral.codigos_aneel_so_2024)} códigos só em 2024 e {n(v.cadastral.codigos_aneel_so_2025)} só em 2025. Referências de evolução: entre os B com DEC/FEC completos em 2022–2023, {pc(v.evolucao.primeiro_risco_regressao_media / Math.max(1, v.evolucao.primeiro_sugerido))} das primeiras sugestões têm sinal de regressão à média. Quando o B não tem esse histórico, o sinal não pode ser avaliado: isso não significa ausência de risco.</li>
        </ul>
        <div className={s.rolagem}>
          <table className={s.tabela} data-testid="conf-met-estabilidade">
            <caption className="caption" style={{ textAlign: "left" }}>Estabilidade do agrupamento (ARI contra a partição publicada; 1 = idêntica)</caption>
            <thead><tr><th scope="col">Teste</th><th scope="col">Resultado</th></tr></thead>
            <tbody>
              <tr><td>Bootstrap ({n(v.estabilidade.bootstrap.reamostras)} réplicas)</td><td>mediana {n(v.estabilidade.bootstrap.ari.p50, 2)} · P10 {n(v.estabilidade.bootstrap.ari.p10, 2)}</td></tr>
              <tr><td>Subamostra de 80%</td><td>mediana {n(v.estabilidade.subamostra_80.ari.p50, 2)} · P10 {n(v.estabilidade.subamostra_80.ari.p10, 2)}</td></tr>
              <tr><td>20 sementes</td><td>mediana {n(v.estabilidade.sementes.p50, 2)} · mínimo {n(v.estabilidade.sementes.p0, 2)}</td></tr>
              {Object.entries(v.estabilidade.especificacao).map(([k_, x]) => <tr key={k_}><td>Especificação: {ROT_ESPEC[k_] ?? k_}</td><td>{n(x, 2)}</td></tr>)}
              {Object.entries(v.estabilidade.ano_de_treino).filter(([a]) => a !== String(p.ano_referencia)).map(([a, x]) => <tr key={a}><td>Treino próprio em {a} × centros de {p.ano_referencia}</td><td>{n(x.ari_treino_proprio_vs_centros_2024, 2)}</td></tr>)}
              <tr><td>Sem uma das {v.estabilidade.distribuidora_fora.testes} maiores distribuidoras</td><td>ARI ≥ {n(v.estabilidade.distribuidora_fora.ari_min, 2)} · concordância dos excluídos ≥ {pc(v.estabilidade.distribuidora_fora.concordancia_min)}</td></tr>
              <tr><td>Sem um dos {v.estabilidade.grupo_economico_fora.testes} maiores grupos econômicos</td><td>ARI ≥ {n(v.estabilidade.grupo_economico_fora.ari_min, 2)} · concordância dos excluídos ≥ {pc(v.estabilidade.grupo_economico_fora.concordancia_min)}</td></tr>
            </tbody>
          </table>
          <table className={s.tabela} data-testid="conf-met-separacao" style={{ marginTop: 12 }}>
            <caption className="caption" style={{ textAlign: "left" }}>Separação por grupo ({p.ano_referencia})</caption>
            <thead><tr><th scope="col">Grupo</th><th scope="col">Conjuntos</th><th scope="col">Silhueta média</th><th scope="col">Silhueta negativa</th><th scope="col">Fronteira (margem &lt; 10%)</th><th scope="col">Jaccard bootstrap (mediana · P10)</th></tr></thead>
            <tbody>{Object.entries(v.separacao.por_grupo).sort((a, b) => Number(a[0]) - Number(b[0])).map(([g, x]) => (
              <tr key={g}><td>Grupo {g}</td><td>{n(x.conjuntos)}</td><td>{n(x.silhueta_media, 2)}</td><td>{pc(x.silhueta_negativa)}</td><td>{pc(x.fronteira_margem_menor_10pct)}</td>
                <td>{n(v.estabilidade.bootstrap.jaccard_por_grupo[g]?.p50, 2)} · {n(v.estabilidade.bootstrap.jaccard_por_grupo[g]?.p10, 2)}</td></tr>))}</tbody>
          </table>
        </div>
      </>}

      <h3 id="conf-met-limitacoes">Limitações científicas e regulatórias</h3>
      <ul>
        <li>Os grupos dependem das variáveis escolhidas (sem consumidores ou sem parcela não urbana, a partição muda bastante). São uma convenção auditável de comparação, não uma tipologia natural.</li>
        <li>Associação não é causa. Clima, vegetação, idade dos ativos, manutenção e operação não estão nos dados.</li>
        <li>Pendente de parecer de especialista em regulação (NUC-7): tratamento de componentes externas (XNC/XPC), exibição de apurações parciais, critério experimental de 5% da reconstrução DIC/FIC, valores oficiais iguais a zero nas referências e a distinção entre oficial ANEEL e métricas derivadas da BDGD. Nenhuma aprovação regulatória está declarada.</li>
      </ul>
    </>
  );
}
