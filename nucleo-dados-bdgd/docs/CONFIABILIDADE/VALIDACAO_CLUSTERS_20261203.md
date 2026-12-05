# Confiabilidade DEC/FEC — validação independente do produto de clusters

**Competência da revisão:** 03/12/2026. **Base de código:** v4 `ceaf0a0`, mais branch de correções `feat/nuc43-decfec-validacao-e-foco-20261203`. **Status:** validação de integridade dos arquivos públicos; **não substitui** parecer regulatório humano NUC-7 nem investigação causal.

## 1. Conceitos, fontes e unidades

- **DEC**: duração equivalente de interrupção por unidade consumidora, em **horas**. **FEC**: frequência equivalente de interrupção por unidade consumidora, em **interrupções**. Os valores e limites de referência são apurados/publicados pela ANEEL; o agrupamento e as métricas BDGD por conjunto são **derivações exploratórias**, não indicadores oficiais substitutos.
- Origem declarada no produto `confiabilidade/indice.json`: ANEEL, recurso de continuidade de **05/11/2026**, versão do índice `gerado_em=2026-11-13T03:24:03Z`. Checar novamente atualização do portal antes da homologação final.
- Referências oficiais: https://dadosabertos.aneel.gov.br/dataset/indicadores-coletivos-de-continuidade-dec-e-fec e https://www.gov.br/aneel/pt-br/centrais-de-conteudos/procedimentos-regulatorios/prodist (Módulo 8).
- Estoques físicos BDGD e geometria do CONJ de **2025**. Densidade de anos anteriores pode usar área de 2025: não interpretar diferenças como mudanças físicas verificadas.
- DEC/FEC e seus limites **não** são características de formação dos clusters. **Não há cálculo financeiro, previsão causal ou recomendação de instalação de ativos** com base nos grupos.

## 2. Resultado da auditoria estática dos produtos versionados

| Invariante | Valor observado |
|---|---:|
| Linhas conjunto × ano (2022–2025) | **12.502** |
| Duplicações da chave `DIST:CONJ:ANO` | **0** |
| 2024: conjuntos totais / contexto válido / DEC+FEC completos / ambos | **3.129 / 2.944 / 3.128 / 2.943** |
| 2025: conjuntos totais / contexto válido / DEC+FEC completos / ambos | **3.147 / 2.979 / 3.013 / 2.865** |
| 2025: com grupo 1–5, e indicador completo | **2.786** (88,5% dos 3.147) |
| 2025: atípicos contextuais | **80** |
| 2025: desfecho incompleto | **134**, incluindo a apuração parcial da Elektro |
| Grupos de contexto selecionados | **5**, referência **2024** |
| Silhouette do k=5 | **0,3024** |
| Estabilidade reamostrada do k=5 | **ARI mediano 0,8472; P10 0,7426** |
| Referências reais de excelência | **5** (uma por cluster, com ambos anos apurados) |
| Links A→B de referências de evolução | **14.350**, para **2.870** alvos |
| Links de evolução com B fora do grupo de A em 2024 | **0** |
| Links de evolução com B sem apuração elegível em 2024/2025 | **0** |

A silhueta de **0,3024** sinaliza separação **moderada** dos grupos. O ARI é evidência de estabilidade sob o procedimento de reamostragem especificado, **não prova homogeneidade perfeita, justiça de ranking nem efeito causal**.

**Treinamento do contexto:** k-means em 2024, sobre `log1p(UC)`, `log1p(km_MT)`, `log1p(UC/km²)` e `% UC não urbana`; escala robusta por mediana/IQR, k candidato 4–10, semente 20261202. Os demais anos são atribuídos aos centros fixos de 2024. Esta opção é apropriada para não usar desfechos posteriores na formação do grupo, mas requer auditoria de reconfiguração do conjunto.

### Atenção — referência de excelência com zero oficial

No grupo 5, a referência real `DIST 2866 / CONJ 14592 — Centro` tem FEC oficial igual a zero em 2024 e 2025, e o próprio produto sinaliza o caso. **Não invalidar nem substituir o número oficial**, mas exigir revisão específica da elegibilidade e da interpretação antes de rotular o conjunto como excelência operacional robusta.

## 3. Correções de interface propostas nesta branch

1. Ocultar as entradas duplicadas de Patrimonial e Investimentos da navegação e busca pública. Rotas técnicas permanecem acessíveis por URL para auditoria; sem exclusão de dados e **sem tocar na v4 congelada**.
2. Grupos comparáveis: incluir recorte **Brasil / grupo econômico / distribuidora** com filtros refletidos igualmente no gráfico, tabela e CSV.
3. `Só elegíveis` passa a significar **grupo homogêneo válido e desfecho completo**, excluindo atípicos e apuração incompleta; `Mostrar excluídos` permite inspecionar ausências com N/D explícito.
4. O gráfico deixa de usar linhas não correspondentes à busca da tabela; as razões DEC/limite e FEC/limite só são disponibilizadas com desfecho comparável. X, Y ou Z indisponíveis não viram zero.
5. Se o gráfico ultrapassar 4.000 pontos, usar amostragem determinística proporcional por grupo e preservar o foco escolhido. **Nunca amostrar o CSV nem o ranking**.
6. Escapar conteúdo textual dos tooltips e permitir abrir o Comparador A×B por **botão acessível por teclado**.
7. Novos testes de integridade de hashes, identidades, coberturas, referências e regras de completude; E2E de recorte, busca e teclado.

Os seletores X/Y/Z **já existiam na v4**, mas Z ainda é codificado por tamanho da bolha (visualização **2D**). A solução 3D rotacionável é escopo adicional de UX/WebGL e **não integra este pacote de validação**.

## 4. Limitações e portões de aceite

**Gates automáticos:** `npm run lint`, `npm run typecheck`, `npm run test`, build e Playwright desktop/mobile; verificar que os arquivos de origem continuam inalterados; repetir no SHA do PR com CI verde. Os testes **não** representam auditoria regulatória independente do CSV bruto: comparam invariantes internos e a materialização publicada.

**Gates científicos:** reconstruir amostra dos DEC/FEC e limites a partir dos recursos originais ANEEL com SHA; checar regra de 12 meses e arredondamentos; análise de sensibilidade de `k`, amostra/ano e features; permutação/confundimento e incertezas para hipóteses; revisão de outliers e mudanças cadastrais. Não confundir cluster de contexto com nível de desempenho.

**Gate regulatório obrigatório:** NUC-7 — especialista identificado deve aprovar/ressalvar/reprovar com fundamento três decisões: (i) XNC/XPC como externas/expurgos; (ii) exposição/exclusão de apurações parciais, especialmente Elektro FEC/2025; (iii) limiar experimental de 5% da reconstrução DIC/FIC. Checklist em `docs/CONFIABILIDADE/CHECKLIST_REGULATORIO.md`. **Não preencher aceite ou assinatura em nome do especialista.**

**Atualização 03/12/2026 (v5):** validação científica reproduzível em [VALIDACAO_CIENTIFICA_V5.md](VALIDACAO_CIENTIFICA_V5.md); pacote do parecer em [PACOTE_PARECER_NUC7.md](PACOTE_PARECER_NUC7.md).

**Go/no-go:** aceitável para demonstração exploratória com fonte e ressalvas, se CI completo verde e Preview inspecionado; **não homologado cientificamente/regulatoriamente para alegações fortes** até as evidências acima.
