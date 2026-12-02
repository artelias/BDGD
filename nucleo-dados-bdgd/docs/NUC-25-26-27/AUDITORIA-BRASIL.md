# NUC-27 — auditoria dos valores Brasil

Executado na nuvem em 01/12/2026, só com artefatos versionados. Inventário automático de todas as rotas com escopo Brasil (Panorama, Matriz, Comparador nas três abas, Evolução, Previsões, Metodologia, Confiabilidade, Laboratório Motor V2, Auditoria de publicações e os 20 itens do Explorar), coletando cada N/D com rótulo, componente e motivo, antes e depois. Matriz completa: [matriz-auditoria-brasil.csv](matriz-auditoria-brasil.csv).

## Causa raiz comum

O universo histórico considerado tem **114** distribuidoras; o pacote 2025 processa **99** (BDGD 2025 publicada). As outras **15** (70, 71, 72, 73, 75, 84, 386, 397, 2904, 5217, 5274, 5279, 6611, 6612, 6896) não têm BDGD 2025. Com isso, `coberturaNacionalIncompleta` faz todo total "Brasil" falhar fechado — o que é **correto**: não existe total nacional comprovado. O defeito era de apresentação: várias telas mostravam N/D sem oferecer o subtotal rotulado, sem a cobertura e, no Comparador, com o motivo errado.

Evidência sobre as 15 (série histórica versionada): nenhuma tem valor validado em 2024; em 2023, só 2 (0,07% das UCs validadas). Só 2 têm incorporação documentada (6611 → 6600, 6612 → 6585). **Declarar o Brasil 2025 completo é decisão de homologação** e depende de prova (pendência 5 em [PENDENCIAS-BASE-LOCAL.md](PENDENCIAS-BASE-LOCAL.md)); esta entrega não a toma.

## Correções (sem mudar resultados oficiais nem o Motor V2)

Contrato único em `web/src/lib/cobertura-nacional.ts`: cobertura (99/114, 15 sem BDGD 2025), rótulo "Subtotal de N distribuidoras com BDGD 2025" e motivo "Total Brasil indisponível: …". Nunca se chama o subtotal de Brasil.

| Tela | Antes | Depois |
|---|---|---|
| Panorama — Inventário de ativos | N/D sem número em todas as linhas | subtotal* rotulado, como os KPIs da mesma tela; motivo no tooltip |
| Explorar — coluna "No recorte" | N/D em todas as categorias quando 1 DIST não tem valor | parte calculada sobre as DISTs completas (98 de 99), com * e nota |
| Explorar — participações nacionais | N/D | N/D mantido + quociente sobre o subtotal disponível, rotulado "não é a participação no Brasil" (só com denominador homogêneo) |
| Explorar — menu lateral | 90.251.993 (UCs ativas) ao lado de 101.961.322 (todas as situações) | número omitido quando a população do item difere da do ativo |
| Evolução — cartões | N/D sem alternativa | N/D mantido + subtotal observado 2025 e painel balanceado (variação, CAGR), rotulados |
| Comparador — referência Brasil | motivo "referência sem valor homologado" | motivo real + nova referência "Subtotal nacional" |
| Matriz — linha total com todas as DISTs | "Total do recorte" | "Subtotal nacional disponível · 99 distribuidoras com BDGD 2025 · não é o total Brasil" |

Mantidos por serem indisponibilidade legítima: "Brasil (cobertura completa)" da Evolução (regra homologada; CI `validate-homologacao-web`), células de ativo inexistente na Matriz, DEC/FEC (não aditivos), totais de cenários do Motor V2 (nacional só Moderado parcial), WAPE de cenários extremos.

## Reconciliação (na nuvem: com o pacote publicado)

`web/tests/cobertura-nacional.test.ts` confere o SHA-256 de `output-publicavel/2025-12-31/ativos_totais.csv` contra o manifesto e, para **todos** os ativos e medidas, que a soma das DISTs com valor no portal é igual à soma do pacote, com o mesmo número de DISTs com valor. Casos representativos:

| Ativo | Medida | Subtotal (portal = pacote) | DISTs com valor | Sem valor |
|---|---|---:|---:|---:|
| Unidades consumidoras | quantidade | 90.251.993 | 98 | 1 |
| Rede de média tensão | km | 3.146.152,064 | 99 | 0 |
| Rede de baixa tensão | km | 1.750.884,381 | 99 | 0 |
| Transformadores de distribuição | quantidade | 6.103.972 | 99 | 0 |
| Transformadores de distribuição | kVA | 241.184.935 | 99 | 0 |
| Chaves | quantidade | 5.268.771 | 99 | 0 |
| Iluminação pública | quantidade | 21.126.745 | 99 | 0 |

## Reconciliação com a base canônica (local, 01/12/2026)

Executada na máquina com a base `D:\NUCLEO_BDGD_2025`, por SQL escrito à parte (`scripts-locais/reconcilia_brasil.py`, sem `77_conceitos.fontes()`), direto no staging Parquet 2025.

**Resultado:** 14 ativos × 99 DIST, com **0 divergências** por DIST e no subtotal nacional. Evidência em [`evidencias-locais/reconciliacao_brasil.csv`](evidencias-locais/reconciliacao_brasil.csv).

| Ativo | Medida | Parquet (SQL próprio) | Portal |
|---|---|---:|---:|
| Rede de média tensão | km | 3.146.152,064 | 3.146.152,064 |
| Rede de baixa tensão | km | 1.750.884,381 | 1.750.884,381 |
| Rede de alta tensão | km | 146.559,431 | 146.559,431 |
| Ramais de ligação | km | 1.588.077,497 | 1.588.077,497 |
| Transformadores de distribuição | quantidade | 6.103.972 | 6.103.972 |
| Transformadores de força | quantidade | 9.659 | 9.659 |
| Chaves | quantidade | 5.268.771 | 5.268.771 |
| Disjuntores | quantidade | 30.918 | 30.918 |
| Religadores | quantidade | 207.693 | 207.693 |
| Iluminação pública (ativa) | quantidade | 21.126.745 | 21.126.745 |
| Geradores (ativos) | quantidade | 3.927.337 | 3.927.337 |
| Subestações | quantidade | 7.792 | 7.792 |
| Alimentadores | quantidade | 27.883 | 27.883 |
| Conjuntos | quantidade | 3.147 | 3.147 |

- **Universo 2025:** nenhuma das 15 DIST históricas sem BDGD 2025 tem staging bruto, Parquet ou processamento local ([`evidencias-locais/universo_2025.csv`](evidencias-locais/universo_2025.csv)).
  - O total continua rotulado como **subtotal nacional (99 de 114)**, nunca "Brasil completo".
- **Recortes com filtros universais e específicos:**
  - 288 recortes compostos com 0 divergências (cubo territorial publicado × SQL independente no Parquet);
  - cubo territorial × inventário e cubos publicados sem divergência em códigos reais.
  - Detalhes em [EXECUCAO-LOCAL.md](EXECUCAO-LOCAL.md).
- **Não reconciliado contra a base canônica:**
  - consumidores, pela regra UC v3 de deduplicação por (COD_ID, PN_CON); a soma segue reconciliada com o pacote, acima;
  - a série 2022–2024, cuja base local não está em staging Parquet. Ela continua reconciliada com o pacote versionado (validadores da série histórica e do contrato nacional no CI).

## Universo nacional por ano, 2022–2025 (auditoria local, 02/12/2026)

O rótulo anterior, "15 de 114 distribuidoras históricas sem BDGD 2025", superestimava a lacuna. Dos 15 códigos, só 3 são lacunas reais de 2025. Evidência completa em [`universo-nacional-2022-2025.csv`](universo-nacional-2022-2025.csv), gerado por `scripts-locais/universo_nacional.py` a partir da série publicada, do índice 2025 e de `eventos_sucessao.csv`.

| Classe | Códigos | No denominador 2025? | Evidência |
|---|---|---|---|
| Em operação com BDGD 2025 | 99 | sim | pacote 2025 |
| **Lacuna 2025** | 2904 Cooperaliança, 5274 Ceres, 5279 Cerci | **sim** | BDGD 2022/2023 publicada e nenhuma em 2024/2025. Seguem como permissionárias: a Cooperaliança foi finalista do Prêmio ANEEL de Satisfação do Consumidor 2025; Ceres e Cerci têm processo tarifário na ANEEL |
| Sucedida | 6611 → 6600 (efetivação 30/04/2023), 6612 → 6585 (30/11/2022) | não; conjuntos na sucessora | `eventos_sucessao.csv` (fontes oficiais citadas) |
| Fora do período | 70, 71, 72, 73, 75, 84, 386, 397, 5217, 6896 | não | Nenhuma BDGD em 2022, 2023, 2024 nem 2025 no acervo; o status regulatório atual não é afirmado aqui. Ex.: o código 6896 (Cejama) não tem BDGD, mas a Cejama publica sob o código 5372 |

**Denominador do período: 102 distribuidoras.**

| Ano | Com BDGD validada | Faltam no universo de 102 | Status |
|---|---:|---|---|
| 2022 | 95 | 7 (Coprel, Cermissões, **Cemig-D**, Celetro, Ceral Anitápolis, Cejama, Cemirim), por competência divergente ou ausência | subtotal |
| 2023 | 94 | 8 (Chesp, Certaja, Ceres, Ceral Anitápolis, Cermoful, Coopercocal, Cetril, Ceral Araruama) | subtotal |
| 2024 | 97 | 5 (Coprel, Cooperaliança, Ceres, Cerci, Ceral Anitápolis) | subtotal |
| 2025 | 99 | 3 (Cooperaliança, Ceres, Cerci) | subtotal |

**Consequências:**
- **Nenhum ano tem total Brasil completo comprovado.**
  - O status de cobertura "completo_tecnico" (2024) e a matriz de homologação com "0 lacunas" em 2024/2025 só contam DISTs que publicaram; as cooperativas sem publicação ficam invisíveis para elas.
  - A interface já não usa esses status como "Brasil": a série "Brasil (cobertura completa)" da Evolução continua N/D e o subtotal é rotulado. A função `anoCompleto` de `lib/evolucao.ts` não é usada por nenhuma tela.
- O motivo do subtotal passa a ser "3 de 102 distribuidoras em operação no período sem BDGD 2025 no pacote (Cooperaliança, Ceres, Cerci)" (`lib/cobertura-nacional.ts`).
  - Código sem classificação documentada conta como lacuna (falha fechada).
- O perfil público do Motor V2 continua com as 114 distribuidoras do universo histórico de projeção; essa regra pertence ao Motor V2 e não foi alterada.

Fontes públicas consultadas em 02/12/2026 (situação das três cooperativas; nenhuma afirma encerramento):
- [Assembleia Legislativa de SC — moção à Cooperaliança, Prêmio ANEEL 2022](https://portalelegis.alesc.sc.gov.br/documentos/zLjYa);
- [MundoCoop — cooperativas catarinenses no Prêmio ANEEL 2025](https://mundocoop.com.br/?p=225153);
- [O Setor Elétrico — reajuste tarifário de permissionárias (Ceres, Cerci)](https://www.osetoreletrico.com.br/?p=160433).
