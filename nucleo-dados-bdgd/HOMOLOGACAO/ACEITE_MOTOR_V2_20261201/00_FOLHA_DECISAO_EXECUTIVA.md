# 00 — Folha de decisão executiva: publicação experimental do Motor V2

**Candidata:** `b7b98dd` (PR #25, sobre a RC 1.1 `d5216a2` do PR #24)
**Produção atual:** `6e9ed95`, com o Motor V2 fechado
**Situação técnica:** concluída; nenhuma pendência de engenharia.
- CI 4/4;
- Vitest 245/245;
- Playwright 367 (a única falha, uma corrida num teste novo, foi corrigida) e 24/24 nas specs do Motor V2;
- Codex APROVADO na 4ª rodada;
- preview com 115/115 hashes do perfil público;
- Next.js 16.4.6, com 0 vulnerabilidades em dependências de produção.

> Nenhum campo abaixo foi preenchido. Esta folha não autoriza nada por si.

## 1. O que falta: só decisões humanas

| # | Decisão | Documento | Quem decide | Independente? | Feito? |
|---|---|---|---|---|---|
| 1 | Executar H1–H6 | `01_CHECKLIST_H1_H6.md` | inspetores indicados (H2 e H3 por pessoas de fora do projeto) | H2, H3: sim | [ ] |
| 2 | Regularizar a RC 1.0 e aceitar a RC 1.1 | `02_ASSINATURA_TERMO_04.md` | responsável técnico, **revisor de engenharia independente**, responsável pela publicação | revisor: sim | [ ] |
| 3 | Autorizar o Motor V2 experimental (25 métricas, sem consumidores e sem kVA) | `03_ASSINATURA_TERMO_08_E_PARECER_10.md` | responsável técnico, **revisor estatístico independente**, **especialista do setor**, responsável pela publicação | revisor e especialista: sim | [ ] |
| 4 | Assinar o parecer científico 10 (não homologar 2026–2030) | idem, seção 5 | os mesmos quatro papéis | idem | [ ] |
| 5 | Autorizar os merges #24 → #25, a variável e o deploy de produção | `04_ROTEIRO_MERGE_DEPLOY_ROLLBACK.md` | responsável pela publicação | — | [ ] |

**Papéis que exigem revisor independente:**
- revisor de engenharia (termo 04);
- revisor estatístico (termo 08 e parecer 10);
- especialista do setor elétrico (termo 08 e parecer 10);
- leitor do H2.

Uma mesma pessoa pode acumular o responsável técnico e o responsável pela publicação, mas **não** um papel independente. A revisão do Codex é evidência de código e não substitui nenhuma assinatura.

## 2. Repositório público

Decidido em 01/12/2026: **opção B**.
- O repositório continua público, sem reescrita de histórico.
- O aviso `web/data-motor-v2/LEIAME.md` entra por PR documental separado, sem alterar os PRs #24 e #25 nem os commits congelados.
- A classificação foi aceita como recomendação técnica: não há informação confidencial; a restrição é científica, não de acesso.

## 3. GO / NO-GO

| Situação | Decisão |
|---|---|
| Engenharia | **GO**: concluída |
| Publicação **hoje** | **NO-GO**: faltam os itens 1–5 da tabela acima |
| Itens 1–4 completos, sem falha crítica e com os papéis independentes assinados | **GO** para o merge e o deploy do item 5, pelo roteiro `04`, com teste pós-publicação e rollback em segundos |
| Só o termo 04 aceito (termo 08 não autorizado) | **GO apenas para a RC 1.1**, com o portão do Motor V2 fechado (merge #24 e deploy sem a variável) |
| Falha crítica em H1–H6 ou papel independente vago | **NO-GO**; a produção permanece em `6e9ed95` |

## 4. Decisão final (preenchimento humano)

| Campo | Valor |
|---|---|
| Decisão | [ ] GO: publicar RC 1.1 + Motor V2 experimental    [ ] GO: publicar só a RC 1.1    [ ] NO-GO |
| Condições ou ressalvas | |
| Data e hora autorizadas para o deploy | |
| Responsável pela publicação (nome) | |
| Assinatura | |
