# 07 — Regularização documental da publicação de 30/11/2026 (`6e9ed95`)

> **Registro de fato, não de aceite.** Este documento descreve o que está em produção e como chegou lá. Ele **não** aprova retroativamente a publicação e não preenche nenhum campo de decisão dos termos `04` (engenharia) ou `10` (científico), que continuam sem assinatura.

## 1. O que aconteceu

Em **30/11/2026, às 14:00 (BRT)**, o domínio oficial `https://nucleo-dados-bdgd.vercel.app` passou a servir o deployment `dpl_8fLms7Za1Zwten4SSX58FbJxCuhn`.

| Campo | Valor |
|---|---|
| Origem | redeploy, com `target: production`, do preview `dpl_AVwVdNEcgJcAHaXpFbiUAmXmANNG` |
| Commit | `6e9ed956cf059a849041dd97cc44157213b789c3` |
| Branch | `feat/inteligencia-confiabilidade-dec-fec-20261111`, head do PR #23 (tela DEC/FEC) |
| Pedido | publicação da tela de confiabilidade DEC/FEC, pedida pelo responsável do produto |
| Build | Vercel `iad1`, `npm ci` + `npm run build` (`vercel.json`), sem variáveis de ambiente no projeto |
| Executor | agente Claude Code, com autorização verbal do responsável para "publicar em produção esse trabalho" |

O PR #23 é empilhado sobre o PR #22, que é a RC 1.0. Por isso `dba5fdf` (head do PR #22) é ancestral de `6e9ed95`. **A publicação levou a RC 1.0 inteira para a produção junto com a tela DEC/FEC.** Antes disso, a produção era `74190e2` (28/10/2026, `feat/metodologia-modelos-por-empresa-20261028`).

No momento da publicação, nada disto estava concluído:
- a inspeção do preview pelo checklist `05`;
- a decisão humana do termo `04`;
- as assinaturas do parecer científico `10`;
- a homologação regulatória da tela DEC/FEC (`docs/CONFIABILIDADE/CHECKLIST_REGULATORIO.md`).

O agente não percebeu, ao publicar, que a RC 1.0 ia junto. Isso foi informado ao responsável depois da publicação.

## 2. Verificação da produção real (30/11/2026)

| Verificação | Resultado | Evidência |
|---|---|---|
| Deployment no domínio oficial | `dpl_8fLms7Za1Zwten4SSX58FbJxCuhn`, READY, aliases `nucleo-dados-bdgd.vercel.app` e dois aliases técnicos | API da Vercel |
| Commit e branch | `6e9ed95` / `feat/inteligencia-confiabilidade-dec-fec-20261111` (log da build: "Cloning … Commit: 6e9ed95") | log da build `bld_245osbk0o` |
| Integridade dos arquivos públicos | **477 de 477** arquivos de `public/` servidos idênticos (SHA-256) ao blob do commit | `evidencias_rc_1_1/verificar_producao.py` → `evidencias_rc_1_1/producao_integridade_6e9ed95.json` (reexecutável por qualquer pessoa: o domínio é público) |
| Rotas | `/`, `/explorar/`, `/matriz/`, `/comparar/`, `/evolucao/`, `/previsoes/`, `/metodologia/`, `/confiabilidade/`, `/auditoria-publicacoes/` e `/design/` com HTTP 200 | idem |
| Tela DEC/FEC | `/confiabilidade/` disponível; os 205 arquivos de `data/confiabilidade/` são idênticos ao commit | idem |
| Portão do Motor V2 | `/data/motor-v2/indice.json` → 404. `/previsoes/` mostra só o aviso "Motor V2 · portão de publicação". Nenhuma série ou cenário do Motor V2 é servido | idem |
| Erros em execução | nenhum erro nos últimos 7 dias (site estático) | `get_runtime_errors` |
| CI no commit publicado | 5 de 5 checks com sucesso: E2E web ([run 43360217507](https://github.com/artelias/BDGD/actions/runs/43360217507)), Python e auditoria da confiabilidade ([43360217521](https://github.com/artelias/BDGD/actions/runs/43360217521)), contrato de dados ([43360217442](https://github.com/artelias/BDGD/actions/runs/43360217442)), patrimônio ([43360217498](https://github.com/artelias/BDGD/actions/runs/43360217498)) e Vercel | API do GitHub, `evidencias_rc_1_1/ci_6e9ed95.json` |
| CI da RC 1.0 (`dba5fdf`) | 6 de 6 checks com sucesso, incluindo hierarquia UCBT/consumidores e anti-leakage | API do GitHub |

**Divergências encontradas:**
1. A build de produção rodou em **Node 26.x**: o log diz "Node.js version changed from 24.x to 26.x". O projeto declara `22.x`, e o `package.json` pede `"engines": { "node": ">=20.9" }`, o que permite a atualização automática. O CI e os testes locais rodaram em Node 22/24. A build terminou sem erro e os arquivos servidos são idênticos ao commit; o risco é só de reprodutibilidade. **Ação:** fixar `engines.node` em `22.x` na próxima candidata (registrado na RC 1.1).
2. Os documentos `04`, `05` e `06` descreviam a produção como `74190e2`, com a RC 1.0 pendente. Esta regularização e os adendos nesses documentos corrigem isso.
3. Nenhuma divergência de dados entre produção, commit e CI.

## 3. Classificação do que está em cada estado

| Estado | Componentes |
|---|---|
| **A. Publicado em produção (sem aceite formal)** | toda a RC 1.0: contagens inteiras, tema do mapa, lateral, completude dos cenários, regra "extremo só com Moderado", portão de plausibilidade, painel único de cenários (`motor_cenarios`), Metodologia, Explorar, Matriz, Comparador e Evolução; **a tela de Confiabilidade DEC/FEC** (PR #23) |
| **B. Testado tecnicamente** | RC 1.0: 281 testes Python do Motor V2, Vitest 196/196, Playwright 352/352 e CI 6/6 em `dba5fdf`. Confiabilidade: 26 testes Python, auditoria do produto sem falhas e CI 5/5 em `6e9ed95`. Zero divergência contra a ANEEL em 12.502 conjunto-anos |
| **C. Validado em preview** | conteúdo do preview de `6e9ed95` conferido em sessão anterior (capturas da tela DEC/FEC). O checklist `05` da RC 1.0 **não foi executado** por um inspetor humano. O Safari em iPhone físico não foi testado |
| **D. Sem homologação regulatória** | DEC/FEC: expurgos, limites, apuração parcial e reconstrução DIC/FIC (`CHECKLIST_REGULATORIO.md`, especialista ainda não designado). Termo de engenharia `04` sem assinatura |
| **E. Experimental** | cenários 2026–2030 do motor publicado (rotulados "simulação condicional"); horizontes h=2 a h=5 classificados como "não homologável com a evidência atual"; 7 métricas com "validação retrospectiva restrita" só em h=1; todo o Motor V2 |
| **F. Preparado, não autorizado para produção** | Laboratório Motor V2 (candidata RC 1.1, só em preview), portão fechado na build de produção |

## 4. Avaliação de risco e recomendação

Não foi encontrado nenhum dos defeitos que justificariam reversão imediata:
- nenhum indicador oficial divergente;
- nenhum vazamento de dados (sem identificadores individuais nem Motor V2);
- nenhum resultado materialmente enganoso (cenários rotulados como simulação condicional, sem intervalos de confiança).

A RC 1.0 corrige defeitos que existiam na produção anterior (`74190e2`), como decimais em contagens e cenários extremos implausíveis sem bloqueio. Uma reversão os traria de volta.

**Recomendação técnica:** manter a produção atual, conforme a diretriz do responsável de não fazer rollback preventivo só por documentação desatualizada, e regularizar com os adendos dos documentos `04`, `05`, `06` e `10`.

**Critérios de retirada:** um rollback para `dpl_Fh8ouusSUWcJUMLb7dty9mEKwLty` exige autorização humana específica. Ele é recomendado se a inspeção do checklist `05` ou o especialista regulatório encontrar falha crítica, ou seja:
- indicador oficial errado;
- contagem fracionária;
- valor bloqueado exibido como previsão;
- dado de outra distribuidora.

## 5. O que esta regularização não faz

- Não registra aceite, aprovação ou homologação de ninguém.
- Não altera o SHA de código avaliado no termo `04` (`1be7a43`) nem o commit definitivo da RC 1.0 (`dba5fdf`). Eles continuam sendo os artefatos testados naquela avaliação.
- Não autoriza a publicação do Motor V2 (decisão própria: termo `08`).
