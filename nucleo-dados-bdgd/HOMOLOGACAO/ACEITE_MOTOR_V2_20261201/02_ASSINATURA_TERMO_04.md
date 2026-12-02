# 02 — Folha de assinatura do termo 04 (aceite de engenharia)

> **Não assinado.** Esta folha vincula a assinatura a um texto e a um commit fixos. O termo original não é alterado: seus registros históricos (adendos de 30/11 e 01/12/2026, matriz, evidências e ressalvas) ficam como estão.

## 1. O que está sendo assinado

| Campo | Valor |
|---|---|
| Documento | `HOMOLOGACAO/ENGENHARIA/04_TERMO_ACEITE_ENGENHARIA.md` |
| Versão do texto | a do commit `b7b98dd2ef830f7d305ae9aa5ea974cbb9557d99` |
| SHA-256 do texto | `e6f085782dc820b3768aa09416fc203e8043b8b6dcdc2b33a45a7f8e08596dbc` |
| Objeto do aceite | **RC 1.1**, commit `d5216a27f7d3102438e7fbe3c4bb460e2929c211` (tag `rc-1.1-20261130-final`, código `1be7a43`), PR #24 |
| Candidata que será publicada | `b7b98dd` = RC 1.1 + Next.js 16.4.6 + perfil público do Motor V2 (PR #25). Esses acréscimos têm suas evidências no documento `10` e são decididos no termo 08 |
| Produção existente | `6e9ed95` (`dpl_8fLms7Za1Zwten4SSX58FbJxCuhn`, RC 1.0 publicada), integridade 477/477 reverificada em 01/12/2026 |
| Checklist humano | H6 de `01_CHECKLIST_H1_H6.md` (checklist `05`, seções 1–10) |

Para conferir o texto: `git show b7b98dd:nucleo-dados-bdgd/HOMOLOGACAO/ENGENHARIA/04_TERMO_ACEITE_ENGENHARIA.md | sha256sum`

## 2. Recomendação técnica (não é decisão)

1. **Regularizar** a publicação existente da RC 1.0 (`6e9ed95`), sem rollback para `dpl_Fh8ouusSUWcJUMLb7dty9mEKwLty`.
2. **Aceitar a RC 1.1 com as ressalvas da seção 6 do termo**, condicionado ao H6 sem falha crítica.

## 3. Decisões (preenchimento humano)

| Questão | Decisão |
|---|---|
| Publicação existente da RC 1.0 (`6e9ed95`) | [ ] regularizar    [ ] rollback para `dpl_Fh8ouusSUWcJUMLb7dty9mEKwLty` |
| RC 1.1 (`d5216a2`) | [ ] aceita    [ ] aceita com ressalvas (itens da seção 6: ______)    [ ] reprovada |
| Resultado do H6 (falhas críticas / maiores) | ______ / ______ |
| Merge do PR #24 (seção 1 de `04_ROTEIRO_MERGE_DEPLOY_ROLLBACK.md`) | [ ] autorizado    [ ] não autorizado |

## 4. Assinaturas

| Papel | Independência exigida | Nome | Função / organização | Decisão | Data | Assinatura |
|---|---|---|---|---|---|---|
| Responsável técnico pelo produto | — | | | | | |
| Revisor de engenharia independente | **sim**: não pode ser o autor nem o responsável técnico; o parecer do Codex é evidência e não substitui esta assinatura | | | | | |
| Responsável pela publicação | — | | | | | |

O aceite só existe com as três linhas preenchidas. Sem o revisor independente, a decisão fica pendente, mesmo que as demais estejam assinadas.

**Assinatura fora do repositório:** o repositório é público. Se preferir não publicar nomes, assine uma cópia em PDF desta folha e registre aqui apenas o SHA-256 do PDF assinado: ______________________________
