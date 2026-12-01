# 03 — Folha de assinatura do termo 08 (publicação experimental) e do parecer científico 10

> **Não assinado.** Esta folha vincula as assinaturas a textos e a um commit fixos. Os documentos originais e seus registros históricos não são alterados.

## 1. O que está sendo assinado

| Campo | Valor |
|---|---|
| Candidata de publicação | `b7b98dd2ef830f7d305ae9aa5ea974cbb9557d99` (branch `pub/motor-v2-experimental-20261130`, PR #25); código validado `c0746f1`; árvore `9e470ec849441f9e887f2e6b71c0ff713e9fa5b7` |
| Termo 08 | `HOMOLOGACAO/ENGENHARIA/08_TERMO_PUBLICACAO_EXPERIMENTAL_MOTOR_V2.md` @ `b7b98dd`, SHA-256 `b575b7681183d82c56809b88a3bac04284d986f23ae80aed6e51c6c220278606` |
| Evidências da candidata | `HOMOLOGACAO/ENGENHARIA/10_CANDIDATA_PUBLICACAO_MOTOR_V2.md` @ `b7b98dd`, SHA-256 `9a5a8f2855ccd4645907f3c91a8704ae6c9fdd9272e2c5f7de7e7fb3b1795ef8` |
| Parecer científico | `HOMOLOGACAO/CIENTIFICA/10_PARECER_CIENTIFICO_CONSOLIDADO.md` @ `b7b98dd`, SHA-256 `51d4911178c4fd407c1de0d7b48333ac973d97777e7cac80af1c2472f3b4f8fc` |
| Perfil público que será servido | `publicacao-experimental-termo-08/1`: 115 arquivos; manifesto `SHA256_PERFIL_PUBLICO_c0746f1.txt`; índice `c986085461b7d4b86ed00d7e9370262bf0bbe752c41af5f7f969ba0480353008` |
| Preview inspecionado | `dpl_J6m51FAyVke536XnXkuhpcjy9Xp5` (115/115 hashes iguais ao manifesto em 01/12/2026) |

Para conferir um texto: `git show b7b98dd:<caminho> | sha256sum`

## 2. Escopo que a assinatura autoriza (termo 08, seção 2, como implementado)

- **Incluídas:** 25 métricas de contagem e extensão (km).
- **Excluídas:**
  - consumidores reconciliados;
  - reguladores, trafo de distribuição, trafo de força e trafo de medida em kVA.
- **Cenários bloqueados:** sem valores nem taxas.
- **Cenários corrigidos:** só com a taxa publicada.
- **Agregados:** somente o Moderado, com a cobertura declarada:
  - 2.191 de 2.850 séries com os três cenários;
  - 102 de 114 distribuidoras com alguma projeção.
- **Horizonte:** 2026–2030 como cenários condicionais **não homologados**; 2027–2030 rotulados não homologáveis.
- **Rótulos públicos:** "Experimental · não homologado", nunca "homologação".
- **Fora da assinatura:** os sete resultados com validação retrospectiva pertencem ao motor publicado (Previsões) e **não** constituem homologação do Motor V2.

## 3. Recomendação técnica (não é decisão)

| Questão (termo 08, seção 11) | Recomendação |
|---|---|
| Disponibilizar ao público | autorizar **após** H1–H6 aprovados, só como laboratório experimental, no escopo acima |
| Horizontes | 2026–2030 com rótulo "não homologável" em 2027–2030 |
| Texto público (seção 7) | manter, com as restrições científicas do parecer 10 |
| Agregados | só o Moderado |
| Parecer 10 | assinar a conclusão de **não homologar** 2026–2030 com a evidência atual |

## 4. Decisões do termo 08 (preenchimento humano)

| Questão | Decisão |
|---|---|
| Disponibilizar o Motor V2 ao público como experimental, no escopo da seção 2 | [ ] autorizar    [ ] não autorizar    [ ] autorizar com escopo diferente: ______ |
| Horizontes exibidos | [ ] 2026–2030 com rótulo "não homologável" em 2027–2030    [ ] só 2026 |
| Texto público da seção 7 | [ ] aprovado    [ ] aprovado com alteração: ______ |
| Agregados só com o Moderado | [ ] confirmar    [ ] outra regra: ______ |
| Resultado H1–H5 (falhas críticas / maiores) | ______ / ______ |
| Ressalvas aceitas (itens H com falha maior) | ______ |
| Merge do PR #25 e deploy (seções 2 e 3 de `04_ROTEIRO_MERGE_DEPLOY_ROLLBACK.md`) | [ ] autorizado    [ ] não autorizado |

| Papel | Independência exigida | Nome / organização | Decisão e ressalvas | Data | Assinatura |
|---|---|---|---|---|---|
| Responsável técnico do motor | — | | | | |
| Revisor estatístico independente | **sim**: não participou da modelagem nem da preparação da candidata | | | | |
| Especialista do setor elétrico | **sim**: externo ao desenvolvimento do motor; pode ser quem fez o H3 | | | | |
| Responsável pela publicação | — | | | | |

## 5. Assinaturas do parecer científico 10 (seção 7 do parecer)

| Papel | Independência exigida | Nome | Decisão (concordo / concordo com ressalvas / discordo) | Data | Assinatura |
|---|---|---|---|---|---|
| Revisor estatístico independente | **sim** | | | | |
| Especialista do setor elétrico (BDGD/regulação) | **sim** | | | | |
| Responsável técnico pelo motor | — | | | | |
| Responsável pela decisão de publicação | — | | | | |

O parecer do Codex (4 rodadas, a última APROVADO) é **evidência de revisão de código**. Ele não substitui nenhuma assinatura acima e não é revisão estatística nem setorial.

**Assinatura fora do repositório:** se preferir não publicar nomes, assine uma cópia em PDF e registre aqui apenas o SHA-256 do PDF assinado: ______________________________
