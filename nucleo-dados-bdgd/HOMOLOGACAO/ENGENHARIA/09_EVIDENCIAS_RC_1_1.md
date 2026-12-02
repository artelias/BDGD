# 09 — Evidências da candidata RC 1.1

> **Registro técnico, não é aceite.** Este documento reúne os testes, o CI, o preview e as revisões independentes da candidata. Nenhum campo de decisão dos termos `04`, `08` ou `CIENTIFICA/10` foi preenchido. O Motor V2 continua com o portão de produção fechado, e a produção (`6e9ed95`) não foi alterada.

## 1. Identificação

| Campo | Valor |
|---|---|
| Branch | `rc/1.1-20261130` |
| Pull request | [#24](https://github.com/artelias/BDGD/pull/24), em **rascunho**, de `rc/1.1-20261130` para `feat/inteligencia-confiabilidade-dec-fec-20261111` (head do PR #23 = produção `6e9ed95`) |
| **SHA de código avaliado** | `dd3c545d18ac1246e7fe643ca56da6d77a0b4b95` |
| Commit definitivo da candidata | filho direto de `dd3c545` que só acrescenta este documento em `HOMOLOGACAO/ENGENHARIA/`. Confira com `git diff --stat dd3c545 rc/1.1-20261130` |
| Tag de congelamento | `rc-1.1-20261130-final`, apontando para o commit definitivo |
| Produção (inalterada) | `6e9ed95`, deployment `dpl_8fLms7Za1Zwten4SSX58FbJxCuhn`, `https://nucleo-dados-bdgd.vercel.app` |
| Data | 30/11/2026 |

Histórico da branch (commits sobre `6e9ed95`):

| Commit | Conteúdo |
|---|---|
| `49a4beb` | merge do parecer científico (`homologacao/cientifica-20261103`) |
| `347d834` | Laboratório Motor V2, aviso público, diretriz 5 e documentos 07 e 08 com os adendos |
| `929c9bc` | `engines.node` 22.x no `package-lock` |
| `8682a04` | gatilhos de CI em push para `rc/1.1-*` |
| `9f1e777` | achados da 1ª revisão do Codex |
| `add77db` | achados parciais da 2ª revisão e correções visuais do preview |
| `dd3c545` | pontos reprovados na 3ª verificação (navegação e teclado) |

## 2. Testes locais no SHA de código `dd3c545`

Ambiente: Windows 10 e Node 24.14.1 (o CI usa Node 22). As builds foram limpas: `out/` e `.next/` foram apagados antes de cada build, com o worktree sem alterações. Os registros estão em `evidencias_rc_1_1/` deste diretório.

| Bateria | Comando | Resultado |
|---|---|---|
| Build de produção + portão | `npm run build` (sem variáveis) e as mesmas verificações do CI | **5 de 5**: sem `out/data/motor-v2`, sem estados do Motor V2, laboratório só com o portão, sem conteúdo de homologação, sem link de navegação para o laboratório; log "portão de publicação fechado" |
| E2E hidratado da build de produção | `PW_PRODUCAO=1 PW_BASE_URL=… npx playwright test` | **1 de 1**: laboratório, Previsões e Metodologia hidratados mostram só o portão; JSON do Motor V2 = 404; sem erro de página |
| ESLint, TypeScript, Vitest | `npm run lint && npm run typecheck && npx vitest run` | ESLint 0 problemas · TypeScript 0 erros · Vitest **233 de 233** (23 arquivos) |
| Build de homologação limpa | `NEXT_PUBLIC_MOTOR_V2=homologacao npm run build` | OK, `out/data/motor-v2/indice.json` presente |
| Playwright completo (desktop, Android, iPhone estreito emulado) | `node scripts/servir-estatico.mjs out 3231` + `PW_BASE_URL=http://127.0.0.1:3231 npx playwright test` | **367 de 367** (38,3 min), sem testes desativados ou pulados |

Execuções anteriores, cujo código foi superado:
- **`9f1e777`:** Playwright completo **367/367** (38,7 min, build limpa) e portão de produção 5/5.
- **`add77db`:** E2E da build de produção 1/1. A execução completa foi interrompida porque a 3ª verificação do Codex pediu correções.

**Python** (executado em `347d834`; `git diff 347d834 dd3c545 -- motor_v2 motor_cenarios confiabilidade` é vazio, e o código Python é o mesmo de `6e9ed95`. Ambiente `.venv-motor`, Python 3.14.3, scikit-learn 1.8.0. Registros em `evidencias_rc_1_1/python_347d834/`):

| Bateria | Resultado |
|---|---|
| `python -m unittest discover -s motor_cenarios -p "test_*.py"` | 25 OK |
| `cenarios.py … --check` | OK: 29 métricas regeneradas e idênticas; 16.010 contagens, 2 na folga de 1 unidade (limite 80) |
| `python -m unittest discover -s confiabilidade/tests -t .` | OK |
| `python -m confiabilidade.auditoria` | `falhas: []` |
| `python -m motor_v2.nacional.testes` | 258 OK e 2 erros de ambiente (faltavam `psutil` e `pyogrio` no venv). Depois de instalá-los, os dois módulos rodaram com 23 OK. Total: **281 de 281** |

Incidente registrado: `motor_v2.nacional.testes` grava a matriz em `D:\NUCLEO_BDGD_2025\motor_v2\nacional\testes\` (fora do Git). A matriz e o manifesto anteriores foram restaurados da versão em Git (`motor_v2/reports/nacional/`, 275/275). O `saida_unittest.txt` anterior, que não estava versionado, foi substituído pela saída de 30/11 (renomeada para `saida_unittest_rc11_20261130_venv_motor.txt`).

## 3. CI (GitHub Actions) no SHA de código `dd3c545`

| Workflow (evento) | Run | Resultado |
|---|---|---|
| Núcleo de Dados BDGD — web 2025 (push): 26 passos, incluindo "Build de produção (portão fechado)", "E2E da build de produção" e o E2E completo (desktop, Android, iPhone estreito) em Node 22 | [46504998740](https://github.com/artelias/BDGD/actions/runs/46504998740) | success |
| Núcleo de Dados BDGD — web 2025 (PR #24) | [46505010624](https://github.com/artelias/BDGD/actions/runs/46505010624) | success |
| Motor V2 — testes sintéticos (hierarquia UCBT ⊂ consumidores, elegibilidade, cenários e contratos físicos) | [46505010740](https://github.com/artelias/BDGD/actions/runs/46505010740) | success |
| Confiabilidade DEC/FEC — testes Python e auditoria do produto | [46505010611](https://github.com/artelias/BDGD/actions/runs/46505010611) | success |
| Núcleo de Dados BDGD — checks 2025 (frontend e contrato de dados) | [46505010530](https://github.com/artelias/BDGD/actions/runs/46505010530) | success |
| Patrimônio MCPSE (push e PR) | [46504998795](https://github.com/artelias/BDGD/actions/runs/46504998795), [46505010618](https://github.com/artelias/BDGD/actions/runs/46505010618) | success |
| Vercel Preview Comments | — | success |

**8 de 8 checks com sucesso** no SHA de código. O commit definitivo, só com documentação, recebe os checks do PR #24 no próprio SHA.

O passo "E2E da build de produção" roda dentro do workflow web, antes da build de homologação. Os runs `cancelled` em SHAs intermediários vêm da regra de concorrência (um push novo cancela o run anterior do mesmo PR) e não são falhas.

## 4. Preview (Vercel)

| Campo | Valor |
|---|---|
| Deployment do SHA de código | `dpl_6y1hMv9gRpnZSdNDDds1bFWzXKQ1`, READY, `githubCommitSha = dd3c545…` |
| Alias da branch (sempre o último commit da candidata) | `https://nucleo-dados-bdgd-git-rc-11-20261130-arthurhenriqueelias-6367.vercel.app` (protegido por login da Vercel) |
| Modo | preview → `VERCEL_ENV=preview` → portão em homologação (`/data/motor-v2/indice.json` = 200, `status_publicacao = HOMOLOGACAO_EXPERIMENTAL_NAO_PUBLICAVEL_EM_PRODUCAO`) |

Inspeção automatizada (`evidencias_rc_1_1/inspecionar_preview.mjs`, Chromium; resultado em `evidencias_rc_1_1/inspecao_preview_dd3c545.json`):
- 9 rotas × 2 viewports (1440 px e 390 px): HTTP 200, **0 erros de console**, **0 px de rolagem horizontal**;
- laboratório: aviso público presente; **15 de 15** células de DIST 6600 · transformadores de força (kVA) idênticas ao JSON servido; nota "(EQ)" e escopo "fora" presentes;
- grupo Energisa · postes: cabeçalho "Ano, Natureza, Observado (soma), Moderado (soma)"; Agressivo e Conservador desativados;
- falhas: **nenhuma**.

## 5. Revisão independente (Codex, somente leitura, sem rede, `gpt-6-astra`, esforço alto)

| Rodada | Objeto | Veredito | Registro |
|---|---|---|---|
| 1ª — completa | `6e9ed95..8682a04` | APROVADO COM RESSALVAS (9 achados: 6 médios, 3 baixos; nenhum crítico ou alto) | `evidencias_rc_1_1/revisao_codex_rc11_a1.md` |
| 2ª — complementar | `8682a04..9f1e777` | APROVADO COM RESSALVAS (6 resolvidos, 3 parciais, nenhum novo) | `evidencias_rc_1_1/revisao_codex_rc11_complementar.md` |
| 3ª — verificação | `9f1e777..add77db` | REPROVADO (largura da navegação; setas no checkbox) | `evidencias_rc_1_1/revisao_codex_rc11_verificacao_final.md` |
| 4ª — confirmação | `add77db..dd3c545` | **APROVADO**, sem achados novos | `evidencias_rc_1_1/revisao_codex_rc11_confirmacao.md` |

Situação final de cada achado:

| # | Achado (severidade) | Situação | Onde |
|---|---|---|---|
| 1 | Soma Moderada dos agregados dependia dos extremos, com motivo errado (médio) | Resolvido | `somaGrupo(…, "moderado")`, motivos na tela e no CSV; Celesc/medidores 2030 = 4.898.229 |
| 2 | Tooltip interpolava HTML do índice (médio) | Resolvido | `escHtml`; `validarIndice` só aceita anos inteiros |
| 3 | `validarDist` dentro do atualizador do `setState` (médio) | Resolvido | validação na cadeia da Promise |
| 4 | Unidades e coortes do termo 08 (médio) | Resolvido | `estatisticas_termo_08.py`: 255 = 243 + 12; 360 registros de 12 DIST; 2.078 + 200 séries |
| 5 | Evidências citadas não versionadas (médio) | Resolvido | `evidencias_rc_1_1/` e este documento |
| 6 | Cobertura de testes (médio) | Resolvido | E2E hidratado da build de produção (local e CI); soma do grupo contra soma independente; parser RFC 4180 com CR, LF e CRLF |
| 7 | Escape de `\r` no CSV (baixo) | Resolvido | `esc` |
| 8 | Radiogroup sem padrão de teclado (baixo, preexistente) | Resolvido | tabindex móvel, setas, Home/End, foco e checkbox preservado; E2E |
| 9 | Node 22 não fixado no CI (baixo) | Resolvido | `actions/setup-node` v4.4.0 fixado por SHA |
| V1 | Valor observado sob a coluna "Conservador" (inspeção do preview; risco de leitura errada) | Resolvido | coluna "Observado" própria nas tabelas da série e do grupo; "—" nos cenários dos anos observados; E2E |
| V2 | Etiqueta "Homologação" cortada na lateral | Resolvido | item "Motor V2" + etiqueta inteira; E2E geométrico que reprova corte em qualquer item |
| N1 | Largura da navegação ainda insuficiente em `add77db` (médio) | Resolvido | idem V2 |
| N2 | Setas no checkbox mudavam o cenário (baixo) | Resolvido | handler restrito aos cartões; E2E |

## 6. Limitações que permanecem (não corrigíveis nesta release ou fora do alcance técnico)

1. **Safari em iPhone físico não testado.** Só há emulação de viewport no Chromium. É o item 11.8 do checklist `05` e exige uma pessoa com o aparelho.
2. **Inspeção humana do preview** pelo checklist `05` (seções 1 a 11) não realizada. A inspeção automatizada (seção 4) cobre rotas, console, rolagem, números do laboratório e agregados, mas não substitui o inspetor.
3. **Homologação científica:** nenhum modelo do Motor V2 é homologado (parecer `10`). Não há como corrigir isso com os dados de 2022 a 2025: são precisas novas origens independentes.
4. **Homologação regulatória DEC/FEC** pendente com o especialista (`docs/CONFIABILIDADE/CHECKLIST_REGULATORIO.md`).
5. **Escopo proposto do termo 08** só é marcado na interface. A filtragem para uma build pública só deve ser implementada depois de uma decisão favorável.
6. **Aviso de segurança do Next.js 16.4.2.** O CLI recomenda atualização (`next upgrade --agent=security`). A atualização não foi feita nesta release para não trocar o framework da candidata. É recomendada como próxima tarefa, com regressão completa.
7. Os 93 testes do Motor V2 que leem a base local (`D:`) não rodam no CI (limitação herdada da RC 1.0).
