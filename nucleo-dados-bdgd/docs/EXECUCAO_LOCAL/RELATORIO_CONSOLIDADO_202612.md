# Relatório consolidado — execução local do Dashboard BDGD (01–02/12/2026)

Execução na máquina local com a base `D:\NUCLEO_BDGD_2025`, pelo Claude Code, com auditoria independente do Codex CLI.
Nenhum merge em produção, nenhum deploy de produção, nenhuma assinatura preenchida e nenhuma alteração das bases BDGD originais.
Produção inalterada: `6e9ed95`. PRs congelados intactos: #24 `d5216a2`, #25 `b7b98dd` e #26 `5e92742`. A tag `rc-1.1-20261130-final` continua em `d5216a2`.

## A. Resumo executivo

| Situação | Itens |
|---|---|
| Concluído tecnicamente (aguarda aceite humano) | NUC-25 (#27), NUC-26 (#28), NUC-27 (#29), auditoria e correções da NUC-31 (#30), NUC-32 (#31) |
| Parcial | Proposta de inferência formal da NUC-31 (branch `exp/nuc-31-inferencia-ajustada`, não executada nem publicada); regressão completa e Preview da branch de integração (ver H) |
| Bloqueado por decisão humana | Aceites H1–H6, termos 04/08, parecer 10, revisão estatística, parecer do setor elétrico, inspeção visual da Foto 1, autorizações de merge e deploy |

## B. Resultados por issue

### NUC-25 — Matriz Nacional, filtros universais (PR #27, `cd888e6`, CI 4/4)
- **Antes:** a nuvem implementou a camada de filtros. Cruzamentos entre níveis, município + localização e qualquer característica do ativo dentro de subestação, alimentador ou conjunto ficavam "indisponíveis" por falta de fonte.
- **Agora:**
  - cubo territorial exato por DIST (ativo × SUB × CTMT × CONJ × MUN × ARE_LOC × características essenciais), gerado dos Parquets locais com as regras do ETL oficial;
  - publicado em `territorial/`: 148 MB, carregados só para as DISTs do recorte;
  - consumido pela camada compartilhada `planoUniversal`, com opções coerentes entre filtros e guarda de vínculo (N/D com motivo, nunca zero).
- **Testes:**
  - Vitest de unidade e de dados (11 conceitos × 99 DIST);
  - E2E com o critério 1 (município + SE + alimentador + conjunto + urbano + fases), em desktop e mobile.
- **Limitações:**
  - só as características essenciais combinam com o recorte de infraestrutura; as demais ficam indisponíveis com motivo;
  - o recorte vale só para a competência 2025.

### NUC-26 — Explorar, filtros universais (PR #28, `44e3b4e`, CI 4/4)
- O painel usa o cubo territorial quando o recorte o exige.
- Guardas por medida compartilhadas com a Matriz: vínculo ausente, N/D nacional e bloqueio oficial do ativo equivalente.
- CSV com `status_resumo`, `motivo_resumo` e `distribuidoras_excluidas`.
- **Codex R1** reprovou com 3 achados maiores e 1 menor; todos foram corrigidos e cobertos por E2E. A R2 confirmou as quatro reproduções corrigidas.
- **Limitação:** a visão técnica por entidade (facetas DDA A1/A2) não tem subestação, alimentador e conjunto, e diz isso na tela.

### NUC-27 — Valores Brasil (PR #29, `0b30d16`, CI 4/4, E2E local 60/60)
- Subtotal rotulado e motivos explícitos (nuvem), reconciliado com os Parquets (local).
- Universo nacional corrigido de 114 para 102 (seção D).

### NUC-31 — Fatores associados (PR #30, `0c0166a`, CI 4/4)
- Ver seção E.

### NUC-32 — Previsões com o Motor V2 (PR #31, `5b26ea1`)
- Ver seção F.

### NUC-28, NUC-29, NUC-30
- Duplicatas funcionais da 25, 26 e 27.
- Vinculadas, com mapeamento critério a critério registrado no Linear; mantidas abertas para decisão humana.

## C. Reconciliação das bases

| Verificação | Escopo | Resultado |
|---|---|---|
| Cubo territorial × tabelas de origem | 99 DIST, 11 conceitos, 1.502 conferências | 0 divergências |
| Cubo territorial × inventário e cubos publicados | 99 DIST | 0 divergências em códigos reais. As 175 diferenças são baldes técnicos documentados: AMBIGUO dobrado em SEM_VINCULO e NA estrutural |
| Recortes compostos × SQL independente no Parquet | 288 recortes, 4 ativos, 9 DIST (26, 31, 6600, 4950, 5370, 390, 47, 2866, 39), de 1 a 6 dimensões | 0 divergências; todos não nulos |
| SUB do registro × `CTMT.SUB` | todas as DIST | 2,7–6,75% dos registros divergem (EQTRMT 6,75%, EQSE 5,65%, SSDMT 4,60%); por isso o cadastro não é usado |
| Subtotal nacional × Parquet (SQL próprio) | 14 ativos × 99 DIST | 0 divergências |
| Codex R1 (independente) | DIST 26 e 31 | 97/97, 380/380, 454/454; UC v3 1.542/1.542; deduplicação de instalação confirmada |

Evidências em `docs/NUC-25-26-27/EXECUCAO-LOCAL.md` e `evidencias-locais/`.

## D. Auditoria nacional (universo e valores Brasil)

**Universo do período 2022–2025: 102 distribuidoras.**
- 99 com BDGD 2025.
- 3 lacunas reais em 2025: Cooperaliança, Ceres e Cerci.
- 2 sucedidas: 6611→6600 e 6612→6585.
- 10 códigos sem BDGD em nenhum ano do período, fora do denominador; o status regulatório desses 10 não é afirmado.

| Ano | Com BDGD validada | Faltam | Total Brasil |
|---|---:|---|---|
| 2022 | 95 | 7 (inclui Cemig-D) | subtotal |
| 2023 | 94 | 8 | subtotal |
| 2024 | 97 | 5 | subtotal |
| 2025 | 99 | 3 | subtotal |

Nenhum ano tem total Brasil completo comprovado. Indicadores não aditivos (DEC/FEC, taxas) não são somados em totais nacionais.

Subtotais 2025 reconciliados com o Parquet, por exemplo:
- rede MT 3.146.152,064 km;
- transformadores de distribuição 6.103.972;
- chaves 5.268.771;
- iluminação ativa 21.126.745.

Matriz por tela: `docs/NUC-25-26-27/matriz-auditoria-brasil.csv`. Universo: `universo-nacional-2022-2025.csv`.

## E. Estatística (NUC-31)

- **O que confere** com `fatores.json` e `estatistica.py`:
  - as nove conclusões, os vereditos, os sinais e a regra de "compatível" (parcial E dentro da distribuidora com IC 95% sem zero no sinal esperado);
  - o contexto (porte, densidade, ruralidade e consumo) e as 300 reamostras por distribuidora.
  - O Codex R2 reproduziu os nove vereditos.
- **Correções:**
  - ressalva de que o p do Spearman bruto supõe independência, o que não vale para conjuntos repetidos entre anos e da mesma empresa;
  - motivo correto da ausência de p no critério composto.
- **Proposta, não aplicada:** teste de interseção-união (IUT) com valores-p bootstrap unilaterais por distribuidora (máximo de parcial e dentro), mais Holm opcional entre as 8 hipóteses.
  - Script `confiabilidade/inferencia_ajustada.py` na branch `exp/nuc-31-inferencia-ajustada`.
  - Não substitui a classificação; depende de aceite científico.

## F. Motor V2 e Previsões (NUC-32)

- **Antes:** Previsões abria com o motor de cenários anterior (V1, "Foto 2") e só tinha um link para o laboratório.
- **Agora, com o portão aberto:** o explorador do Motor V2 vem primeiro. É o mesmo componente do laboratório: família, ativo/métrica, distribuidora/grupo, três cenários, comparação, histórico, modelo, cobertura e CSV.
- **Variáveis usadas pelo modelo:**
  - lidas do produto servido;
  - nos paramétricos, com coeficientes; baseline sem variável explicativa; nenhuma inferida.
- **V1:** fica abaixo, rotulado como anterior, sem números comuns aos do V2.
- **Portão fechado (produção):** página idêntica à anterior; nada do V2 é servido.
- **Validação local:**
  - produção: portão fechado, sem marcador no HTML, E2E aprovado;
  - publicação simulada: perfil `publicacao-experimental-termo-08/1`, 25 métricas, E2E aprovado;
  - homologação: E2E do Motor V2, cenários e acessibilidade aprovados.
- **Codex R3: APROVADO COM RESSALVAS.** Um achado menor, já corrigido.
- **Limitação:** as fotos originais não estavam disponíveis; a comparação visual fica para inspeção humana.
- **Aceites humanos restantes do Motor V2:** H1–H6, termos 04 e 08, parecer 10.

## G. Revisão Codex

| Rodada | Escopo | Parecer | Resolução |
|---|---|---|---|
| R1 | Dados/ETL + Explorar (NUC-25/26) | REPROVADO (3 maiores, 1 menor); dados conferidos | todos corrigidos (`44e3b4e`) e cobertos por E2E |
| R2 | Integração (R1, Brasil, frontend, estatística, publicação) | sem parecer formal: interrompida pelo limite de uso do Codex | conclusões parciais todas favoráveis (ver B, D, E, F); o frontend amplo (C) não chegou a ser concluído |
| R3 | NUC-32 | APROVADO COM RESSALVAS (1 menor) | corrigido (`5b26ea1`) |

## H. Integração

- **Branch:** `integracao/dashboard-bdgd-20261202`, montada só por merges, sem cherry-pick e sem reescrita.
- **Conteúdo:**
  - NUC-27 (que contém NUC-25 e NUC-26 sobre #25/#24);
  - NUC-32;
  - #26 (docs de aceite);
  - NUC-31 (#30, que nasceu de `6e9ed95` e entrou sem conflitos).
- O resultado da regressão completa local e o Preview estão no fim deste arquivo (seção "Estado final").

## I. Próximas decisões humanas

- **Inspeção em iPhone e com leitor de tela real:** H1 e H5. Inclui o Previsões novo e a comparação visual com a Foto 1.
- **Parecer estatístico:**
  - leitura das nove hipóteses (NUC-31);
  - eventual adoção da proposta IUT;
  - parecer científico 10 do Motor V2.
- **Parecer técnico do setor elétrico:**
  - H3 do Motor V2;
  - plausibilidade dos recortes territoriais;
  - status regulatório dos 10 códigos fora do período e das 3 cooperativas.
- **Assinatura de engenharia:** termo 04, com revisor independente.
- **Autorização de merge:** cadeia #24 → #25 → #27 → #28 → #29, mais #26, #30 e #31.
- **Autorização de deploy:** produção e variável `MOTOR_V2_PUBLICACAO`, conforme o roteiro 04 do #26.
- **Decisão sobre duplicatas:** NUC-28, NUC-29 e NUC-30.

## Estado final (02/12/2026)

| PR | Issue | Commit | CI | Linear |
|---|---|---|---|---|
| #27 | NUC-25 | `cd888e6` | 4/4 | In Review |
| #28 | NUC-26 | `44e3b4e` | 4/4 | In Review |
| #29 | NUC-27 | `0b30d16` | 4/4 | In Review |
| #30 | NUC-31 | `0c0166a` | 4/4 | In Review |
| #31 | NUC-32 | `5b26ea1` | 4/4 | In Review (Preview `dpl_3dfQ7sSd18SQ8v2UbWisePaAuN13`) |

**Regressão local da branch de integração:** `c16a6fa` + este relatório.
- **TypeScript e ESLint:** limpos.
- **Vitest:** 385/386. A única falha é o SHA-256 do pacote, por conversão CRLF do checkout no Windows; o conteúdo versionado confere com o manifesto e o teste passa no CI Linux.
- **Build de produção:** portão do Motor V2 fechado, sem `out/data/motor-v2` e sem marcador do V2 no HTML ou nos JSON. E2E de produção aprovado.
- **Publicação simulada:** perfil termo 08; E2E de publicação e do perfil público aprovados.
- **Build de homologação, suíte Playwright completa:** todos os testes aprovados, exceto 1 pulado (já pulado na base).
  - O servidor estático local (`serve`) caiu por `EMFILE` (limite de descritores do Windows com os 1.189 arquivos territoriais).
  - Os testes interrompidos foram reexecutados com `--last-failed` e depois arquivo por arquivo, todos aprovados.
  - Isso é limitação do ambiente local, não do produto; o CI Linux roda a suíte inteira.

**Revisão Codex nesta etapa:**
- **R2** foi interrompida pelo limite de uso do Codex, com conclusões parciais favoráveis.
- **R3** (NUC-32): aprovado com ressalvas, achado corrigido.
- O bloco C da R2 (regressão ampla do frontend pela revisão independente) não foi concluído pelo Codex. A regressão automatizada acima cobre o mesmo escopo.
