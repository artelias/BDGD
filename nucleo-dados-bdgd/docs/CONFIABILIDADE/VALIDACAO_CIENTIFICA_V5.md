# Confiabilidade DEC/FEC — validação técnica e científica reproduzível (candidata v5)

**Data:** 03/12/2026 · **PR:** #53 (`feat/nuc43-decfec-validacao-e-foco-20261203`) · **Issues:** NUC-39, 40, 41, 42, 43, 44, 45, 7.
**Estado:** validação técnica/estatística concluída nesta versão; **sem aprovação regulatória** (NUC-7 aguarda especialista).
Complementa [VALIDACAO_CLUSTERS_20261203.md](VALIDACAO_CLUSTERS_20261203.md) (integridade dos JSON), que não constitui validação
científica por si só.

## Como reproduzir

```bash
PY=D:/NUCLEO_BDGD_2025/.venv-motor/Scripts/python.exe        # numpy, scipy, scikit-learn, duckdb
export PYTHONUTF8=1                                          # a partir de nucleo-dados-bdgd/
$PY -m confiabilidade.clusters                               # grupos, excelência, evolução (determinístico, semente 20261202)
$PY -m confiabilidade.hipoteses_cluster --B 500              # hipóteses por grupo, versão 2 (efeito ajustado)
$PY -m confiabilidade.validacao_clusters --B 200             # esta validação: docs/CONFIABILIDADE/validacao/ + clusters/validacao.json
$PY -m unittest discover -s confiabilidade/tests -t .
```

Saídas: `docs/CONFIABILIDADE/validacao/resultados.json` (completo) e CSVs de apoio (`v1_divergencias.csv`,
`v2_elegibilidade_por_distribuidora_2025.csv`, `v5_atipicos.csv`, `v6_variacao_cadastral_2024_2025.csv`,
`v7_evolucao_primeiro_sugerido.csv`). Resumo público para a Metodologia: `web/public/data/confiabilidade/clusters/validacao.json`.

---

## V1. Reconciliação com os arquivos originais da ANEEL

Fonte relida do zero (sem passar pelo pipeline de publicação): indicadores coletivos 2020–2029 (Parquet, SHA-256
`a0d7f00e8313b8d04ca7f1f30e812823af719dc88a7a8788101e9694245f1078`) e limites (CSV, SHA-256
`99c5065c1375c3da7949bc6fcac44679d430a362e0726e57a4b81836891c3cbd`), gerados pela ANEEL em 05/11/2026 e baixados em 11/11/2026.

| Ano | Conjunto-anos | DEC anual = Σ 12 meses | FEC anual | Limites DEC/FEC | Sem limite publicado |
|---|---:|---:|---:|---:|---:|
| 2022 | 3.110 | 3.110 | 3.110 | 3.098 | 12 |
| 2023 | 3.116 | 3.116 | 3.116 | 3.112 | 4 |
| 2024 | 3.129 | 3.129 | 3.129 | 3.128 | 1 |
| 2025 | 3.147 | 3.147 | 3.147 | 3.147 | 0 |

**0 divergências** (tolerância 0,011; diferença máxima observada 0,00) em DEC, FEC, meses apurados e limites; 0 conflitos de valor
mensal. Identidade: nenhum conjunto mudou de nome ou de agente entre 2024 e 2025. As únicas diferenças de agente frente ao índice
são incorporações societárias em 2022–2023 (Energisa Nova Friburgo → EMR; Energisa Borborema → EPB).

## V2. Exclusões e diferenças entre empresas

Motivos (conjunto-anos; um conjunto pode ter mais de um):

| Motivo | 2022 | 2023 | 2024 | 2025 |
|---|---:|---:|---:|---:|
| Densidade ausente (sem polígono) | 669 | 464 | 51 | 0 |
| Infraestrutura BDGD ausente | 311 | 13 | 3 | 0 |
| Consumidores ANEEL × BDGD divergentes (> 15%) | 86 | 291 | 134 | 148 |
| Apuração com menos de 12 meses | 1 | 3 | 0 | 134 |
| Rede MT igual a zero | 1 | 0 | 0 | 20 |
| Sem limite regulatório | 12 | 4 | 1 | 0 |

Distribuidoras com menos de 70% de conjuntos elegíveis em 2025 (≥ 5 conjuntos): **Neoenergia Elektro** (0 de 130: apuração
parcial), **Equatorial GO** (0 de 147: todos com consumidores ANEEL × BDGD divergentes) e **Certel** (4 de 6). A ausência da
Equatorial GO em 2025 é material para comparações regionais e está registrada para o parecer (D5).

**Elektro 2025:** a ANEEL não publica o FEC de **junho** em nenhum dos 130 conjuntos (padrão único). Todos ficam com desfecho
incompleto; 109 recebem grupo de contexto, mas nenhum entra em ranking, posição, referência de excelência ou de evolução. O DEC
2025 completo é exibido.

## V3. Reprodução do agrupamento

Reexecução independente com as mesmas transformações (`log1p` em consumidores, rede MT e densidade; parcela não urbana linear),
escala robusta de 2024, k-means (scikit-learn, `n_init=20`, semente 20261202), corte de atípicos no percentil 97,5:
**10.673 de 10.673 atribuições idênticas** (todos os anos com contexto).

Escolha de k (treino 2024; aprovado = menor grupo ≥ 30, ≥ 5 distribuidoras por grupo, ARI mediano ≥ 0,80 e P10 ≥ 0,60):

| k | Silhueta | ARI mediano | ARI P10 | Menor grupo | Aprovado |
|---:|---:|---:|---:|---:|:---:|
| 4 | 0,330 | 0,877 | 0,460 | 431 | não (P10) |
| **5** | **0,302** | **0,847** | **0,743** | 251 | **sim** |
| 6 | 0,281 | 0,753 | 0,652 | 243 | não |
| 7 | 0,285 | 0,775 | 0,453 | 111 | não |
| 8–10 | 0,273–0,279 | 0,548–0,676 | 0,450–0,544 | 66–98 | não |

k = 4 tem silhueta maior, mas instabilidade na cauda (P10 0,46); k = 5 é o único aprovado.

## V4. Estabilidade

ARI contra a partição publicada (1 = idêntica):

| Teste | Resultado |
|---|---|
| Bootstrap (200 réplicas, n_init 5) | mediana **0,859** · P10 **0,626** · P5 0,595 |
| Subamostra de 80% sem reposição (200) | mediana 0,914 · P10 0,784 |
| 20 sementes do k-means | mediana 0,995 · mínimo 0,886 |
| Sem consumidores | **0,389** |
| Sem rede MT | 0,685 |
| Sem densidade | 0,705 |
| Sem parcela não urbana | **0,457** |
| Escala média/desvio-padrão | 0,763 |
| Com rede MT por alimentador | 0,720 |
| k = 4 · k = 6 | 0,601 · 0,667 |
| Treino próprio em 2022 · 2023 · 2025 (× centros de 2024) | 0,682 · 0,800 · 0,848 |
| Sem uma das 12 maiores distribuidoras | ARI 0,819–0,968 · concordância dos excluídos 89–99% |
| Sem um dos 8 maiores grupos econômicos | ARI 0,819–0,963 · concordância dos excluídos 89–99% |

Estabilidade por grupo (Jaccard de Hennig, bootstrap): G1 0,86 (P10 0,63) · **G2 0,84 (P10 0,42)** · G3 0,87 (0,75) · G4 0,85 (0,68)
· G5 0,95 (0,78). Transições do mesmo conjunto entre anos (centros fixos): 2,6% (2022→2023), 3,2% (2023→2024), 2,5% (2024→2025).

**Leitura:** a partição é estável a sementes, subamostragem, retirada de empresas e grupos econômicos, e ao longo do tempo; é
**moderadamente** sensível à reamostragem completa (P10 0,63) e **fortemente dependente das variáveis** (sem consumidores ou sem
parcela não urbana, ARI < 0,5). Os grupos são uma convenção auditável de comparação, não uma tipologia natural. O G2 é o menos
robusto.

## V5. Separação, distância aos centros e atípicos

| Grupo (2024) | Conjuntos | Distribuidoras | Silhueta média | Silhueta < 0 | Fronteira (margem < 10%) | Distância ao centro (mediana · P90) |
|---|---:|---:|---:|---:|---:|---:|
| 1 | 251 | 54 | 0,180 | **17,1%** | 11,2% | 0,99 · 1,66 |
| 2 | 439 | 45 | 0,208 | 9,1% | 12,5% | 0,72 · 1,19 |
| 3 | 742 | 51 | 0,255 | 3,6% | 10,8% | 0,69 · 1,05 |
| 4 | 676 | 42 | 0,298 | 0,2% | 10,1% | 0,63 · 0,91 |
| 5 | 836 | 34 | 0,434 | 0,2% | 4,6% | 0,61 · 1,01 |

Silhueta global **0,302** (separação moderada); 9,1% dos conjuntos estão na fronteira entre dois grupos (2ª distância até 10% maior
que a 1ª). **Não é correto afirmar que os grupos são homogêneos.** Os G1 e G2 (porte pequeno) concentram fronteira e silhueta
negativa.

Atípicos (distância > 1,565): 68 (2022), 57 (2023), 74 (2024), 80 (2025); concentrados em Light, Equatorial PA, Neoenergia Coelba e
Energisa TO. Perfil: muito menores que a mediana (≈ 3,6 mil UC × 23,8 mil; ≈ 110 km MT × 578 km em 2024) e mais rurais (41% × 13%).
Lista em `validacao/v5_atipicos.csv`.

## V6. Risco cadastral na comparação 2024 → 2025

| | Pares | UC varia > 10% | UC > 30% | Rede MT > 10% | Rede MT > 30% | Nome/agente mudou | Grupo mudou |
|---|---:|---:|---:|---:|---:|---:|---:|
| Todos os conjuntos | 3.081 | **18,9%** | 9,3% | 4,8% | 2,5% | 0 / 0 | 70 |
| Referências B de evolução | 430 únicas | 9,3% | 0% | 1,4% | 0% | 0 / 0 | 8 |

48 códigos ANEEL existem só em 2024 e 66 só em 2025 (reconfigurações de conjuntos). A regra de evolução exclui variação cadastral
> 30% (UC ou rede MT); variações de 10–30% permanecem possíveis e estão indicadas na tabela A×B. A área usada na densidade é a do
polígono de 2025 para todos os anos.

## V7. Referências de excelência e de evolução (NUC-41, 42, 45)

**Excelência (um conjunto real por grupo):**

| Grupo | Referência | DEC / FEC 2024 | DEC / FEC 2025 | Candidatos | Observação |
|---|---|---|---|---:|---|
| 1 | Equatorial PA · JURUTI II | 23,15 / 6,64 | 29,89 / 9,30 | 88 | só 2025: outra escolha (Coelba, Santa Brígida) |
| 2 | Equatorial PA · MUANÁ | 2,48 / 0,90 | 7,05 / 6,69 | 215 | **÷ limite mais que dobrou** (sinalizado: `alerta_piora`) |
| 3 | Neoenergia Coelba · RIBEIRA DO POMBAL | 6,09 / 1,86 | 6,59 / 2,07 | 382 | só 2025: outra escolha (Teofilândia) |
| 4 | Energisa AC · TANGARÁ | 9,00 / 4,24 | 7,76 / 3,66 | 363 | robusta nas sensibilidades |
| 5 | Copel-Dis · Centro | 0,00 / 0,00 | 0,01 / 0,00 | 553 | **DEC zero em 23 de 24 meses e FEC zero em 24 de 24** |

Todas têm 12 meses nos dois anos, identidade estável (nome e agente) e estão abaixo dos limites. O caso do G5 não foi descartado
(valor oficial), mas a referência fica **sob ressalva**: a alternativa sem zero oficial é publicada
(`sensibilidade.sem_valor_oficial_zero`: **Light · COPACABANA**) e exibida na tela; a decisão é do parecer regulatório (NUC-7, D4).

**Evolução 2024→2025 (5 por alvo, 2.870 alvos, 14.350 vínculos):** período completo em 100%, identidade consistente em 100%,
mesmo grupo de 2024 em 100%. **Correção desta versão:** a regra anterior só excluía o decil pior de 2024; a validação encontrou
27,6% das primeiras sugestões com DEC ÷ limite de 2024 acima de 1,2 × a média 2022–2023 do próprio B (melhora possivelmente
**regressão à média**). Agora esses candidatos vão para o fim da fila e, quando sugeridos, exibem aviso; resultado: **0** vínculos
com o sinal **entre os B com histórico**. O sinal não é avaliável quando o B não tem DEC/FEC completos em 2022–2023: 101 dos 430 B
únicos, 645 das 2.870 primeiras sugestões (22,5%) e 3.138 dos 14.350 vínculos (21,9%). Para esses, a ausência de sinal **não**
significa ausência de risco de regressão à média. Mudanças de infraestrutura observadas nas primeiras sugestões (BDGD 2024 × 2025): rede MT e BT em 100% (extensão
cadastral varia anualmente), transformadores 99,8%, religadores 90,1%, telecomandados 83,8%, alimentadores 41,7%, subestações
20,5%. São observações, **não causas**; podem refletir obra ou atualização cadastral.

**Revisão independente integrada (PR #54):** medianas e quartis de DEC, FEC e limites nos perfis dos grupos passaram a usar só
conjuntos com desfecho completo, como já faziam percentis e rankings: 38 de 336 resumos mudaram (ex.: G2 2025, DEC mediano
7,72 → 8,20 h com n 402 → 360); atribuições, referências, perfil físico e valores oficiais ficaram idênticos. Na evolução, 323 dos
2.870 alvos têm apuração, contexto ou identidade cadastral incomparável em 2024 ou 2025 (279 com apuração 2025 incompleta, 213 com
variação cadastral; motivos não exclusivos): os valores observados continuam visíveis, mas Δ e razões sobre limite do lado
incomparável ficam N/D na tela e no CSV. Os 430 B sugeridos são comparáveis nos dois anos. Detalhes em
[REVISAO_INDEPENDENTE_V5.md](REVISAO_INDEPENDENTE_V5.md).

**Comparador A×B:** layout Empresa A / Conjunto A e Empresa B / Conjunto B preservado. No seletor Empresa B, o grupo
"Referências automáticas" oferece: perfil estatístico do grupo (rotulado como não real), **excelência do grupo (conjunto real)**
e **melhorou 2024→2025 (conjunto real)**. Nenhuma distribuidora fictícia é criada.

## V8. Hipóteses por grupo (NUC-44) — revisão do efeito ajustado

A versão 1 publicava o valor-p e o q-valor do **Spearman bruto**, que não servem para conclusões ajustadas. Versão 2:
correlação parcial de postos (controle de contexto); IC 95% e p por bootstrap de **distribuidoras inteiras** (500 réplicas;
conjunto-anos do mesmo conjunto e da mesma empresa reamostrados juntos); **q de Benjamini–Hochberg sobre os 40 p ajustados**.
Compatível exige q < 0,05, IC do parcial e do efeito dentro da distribuidora-ano sem zero com o mesmo sinal, e sinal esperado.
Não sustentada exige efeito significativo (q < 0,05) no sentido contrário **ou equivalência**: os dois IC 95% inteiros dentro de
±0,10. Estimativa pontual pequena com IC largo é inconclusiva (ausência de evidência não é evidência de ausência).

| Grupo | n conj.-anos (conjuntos; distribuidoras) | Compatível | Inconclusiva | Não sustentada |
|---|---|---|---|---|
| 1 | 778 (247; 53) | H6a | H1, H2, H3, H4, H5, H5b, H6b | — |
| 2 | 1.498 (487; 48) | H6a | H1, H2, **H3**, H4, H5, H5b, **H6b** | — |
| 3 | 2.589 (826; 52) | H6a | H1, H2, H3, H4, H5, H5b, H6b | — |
| 4 | 2.372 (770; 46) | H6a, H6b | H1, **H2**, H3, H4, H5, H5b | — |
| 5 | 3.044 (905; 37) | H6a, H3 | H1, **H2**, H4, H5, H5b, H6b | — |

**Totais:** 7 compatíveis, 33 inconclusivas, 0 não sustentadas (versão 1: 11, 28, 1). O G1 H5 (seccionamento, parcial −0,04,
IC −0,30 a +0,19) chegou a ser publicado como "não sustentada (desprezível)" numa revisão intermediária; com a exigência de
equivalência, passou a inconclusiva. A regra nacional (`estatistica.veredito`) tem o mesmo critério antigo, mas nenhum veredito
nacional publicado é "não sustentada"; fica registrado para correção numa revisão do estudo nacional. Em negrito, os quatro que eram compatíveis e
**não resistem à correção por múltiplas comparações** sobre o efeito ajustado (q 0,060–0,093). Sustentado em todos os grupos: maior
densidade associada a DEC menor (H6a, parcial −0,18 a −0,52, q = 0,023). O p mínimo do bootstrap é 2/501 ≈ 0,004 (resolução de
B = 500).

**Interação (os efeitos diferem entre grupos?):** teste de Wald com covariância por bootstrap conjunto de distribuidoras,
q BH sobre 8 hipóteses. Diferenças sustentadas para **H5b** (religadores; q = 0,016), **H6a** (densidade; q = 0,016) e **H6b**
(parcela não urbana; q = 0,016). Sem evidência de diferença para H1–H5.

**H7 por grupo (variação 2022→2023 da infraestrutura × variação 2023→2025 do indicador):** G1 **não testado** (≤ 139 conjuntos
comparáveis, abaixo de 200); G2–G5 **inconclusivos**. Um item com IC sem zero (G3, religadores × FEC, ρ = −0,15) entre 32
testados sem correção não sustenta conclusão: quatro anos e mudanças cadastrais limitam a leitura temporal.

**Limitações:** associação não é causa; variáveis ausentes (clima, vegetação, idade dos ativos, manutenção); p bootstrap por
inversão do IC é aproximado; a análise **nacional** (`fatores.json`) continua com o critério anterior (IC sem correção por
múltiplas comparações) e não foi alterada nesta missão.

## Decisões pendentes do especialista regulatório

Ver [PACOTE_PARECER_NUC7.md](PACOTE_PARECER_NUC7.md): D1 XNC/XPC (efeito ≤ 0,01% do DEC); D2 apurações parciais (Elektro 2025);
D3 regra experimental de 5% da reconstrução; D4 zero oficial na excelência do G5; D5 oficial × derivado (inclui Equatorial GO 2025
fora dos grupos). **Nenhuma aprovação regulatória está declarada.**

## Go / no-go técnico

- **Go** para demonstração e homologação funcional, com as ressalvas exibidas na tela (grupos moderadamente separados, referências
  sob ressalva, hipóteses exploratórias).
- **No-go** para alegações fortes: homogeneidade dos grupos, efeito causal de infraestrutura, excelência do G5 sem parecer, e
  qualquer conclusão nacional baseada no valor-p bruto.
