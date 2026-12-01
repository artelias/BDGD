# 08 — Termo de decisão: publicação experimental do Motor V2

> **Atualização de 01/12/2026:** o escopo da seção 2 está implementado nos artefatos servidos (perfil `publicacao-experimental-termo-08/1`) na candidata `pub/motor-v2-experimental-20261130`; evidências em `10_CANDIDATA_PUBLICACAO_MOTOR_V2.md`. A seção 12 traz as recomendações técnicas. **Os campos de decisão continuam em branco.**

> **Minuta para decisão humana. Nada aqui está autorizado.** O portão de produção do Motor V2 continua fechado: a build de produção remove `public/data/motor-v2`, e o CI reprova uma build de produção que o exponha. Este termo não altera o parecer científico `10`: **nenhum modelo do Motor V2 é cientificamente homologado.** O que se decide aqui é apenas se cenários **experimentais e rotulados** podem ficar disponíveis ao público.

## 1. Objeto

| Campo | Valor |
|---|---|
| Produto | Laboratório Motor V2: projeções por distribuidora, ativo e métrica (`/laboratorio-motor-v2/`) |
| Esquema do produto | `motor-v2-homologacao/1`; contrato nacional SHA-256 `8c3d7c77ef536c58…` |
| Candidata | branch `rc/1.1-20261130`. O commit exato e o preview estão em `09_EVIDENCIAS_RC_1_1.md` |
| Universo | 114 distribuidoras × 30 combinações de objetivo e métrica = 3.420 registros, todos com estado documentado (bloqueio técnico = 0) |
| Histórico | competências de 2022 a 2025 (diretriz de 04/11/2026: nada anterior a 2022) |
| Projeção | 2026–2030, cenários Conservador, Moderado e Agressivo |

## 2. Escopo proposto para a publicação experimental

**Incluídas (por distribuidora):** 25 combinações de contagem e extensão (km). São elas:
- alimentadores, bancos de capacitores, barramentos, chaves e circuitos AT;
- conjuntos, disjuntores, geradores, iluminação e medidores;
- postes, ramais (km), reatores, rede AT (km), rede BT (km) e rede MT (km);
- reguladores (quantidade), religadores, seccionalizadores, subestações e torres;
- transformadores de distribuição (quantidade), transformadores de força (quantidade), transformadores de medida (quantidade) e UCBT.

**Fora do escopo:**

| Combinação | Motivo |
|---|---|
| consumidores (quantidade) | a série do Motor V2 é a reconciliada (UCBT + complemento). Pela diretriz 2, ela é referência interna e não substitui a série pública de consumidores do contrato |
| transformadores de distribuição, de força e de medida (kVA) | o parecer `10` classifica as métricas em kVA como não homologáveis em h=1. A potência pelo equipamento (EQ) e pela instalação (UN) são conceitos distintos (diretriz 3): 183,6 GVA contra 177,5 GVA em 2025 |
| reguladores (kVA) | a potência própria e a passante são grandezas diferentes, com semântica heterogênea em 33 distribuidoras (diretriz 4). Não existe total nacional aditivo |

**Implementação (candidata de publicação):** o portão nunca copia o produto interno. Quando aberto, ele gera em `public/data/motor-v2/` o perfil público `publicacao-experimental-termo-08/1` (`web/scripts/motor-v2-publico.mjs`):
- só as 25 combinações acima, nas 114 distribuidoras;
- nenhuma série de consumidores reconciliados nem de kVA;
- nenhuma taxa que reconstrua um cenário bloqueado ou o valor original de um corrigido;
- nenhum total nacional dos extremos;
- o índice declara as combinações e as distribuidoras excluídas, com o motivo.

A interface recusa qualquer arquivo fora desse perfil. Testes (Vitest, E2E) e verificações do CI reprovam a exposição. Detalhes e evidências em `10_CANDIDATA_PUBLICACAO_MOTOR_V2.md`.

## 3. Horizontes, modelos e versões

| Item | Situação |
|---|---|
| 2026 (h=1) | erro retrospectivo medido nas origens 2023→2024 e 2024→2025: WAPE mediano de 1,3% e p90 de 11,8% nas 2.278 séries projetadas com âncora 2025 e erro medido (2.078 com as duas origens, 200 com uma só). Estatísticas reproduzíveis por `evidencias_rc_1_1/estatisticas_termo_08.py`. Isso **não** é validação retrospectiva restrita no sentido do parecer `10`, que vale só para 7 métricas do motor publicado |
| 2027–2030 (h=2 a 5) | **não homologável com a evidência atual**: extrapolação com fórmula explícita, sem nenhuma verificação retrospectiva |
| Modelos da trajetória Moderada | 2.176 séries por baseline de política (persistência, deriva, CAGR), 425 por ML (OLS, Ridge, Elastic Net, Poisson, Random Forest, HGB, em painéis de comparáveis ou do grupo econômico) e 102 por reconciliação hierárquica (consumidores). Um ML só é escolhido se for ≥ 5% melhor que o melhor baseline e não for pior em nenhuma origem |
| Coeficientes | 214 de 214 modelos lineares com coeficientes recuperados e verificados (reajuste determinístico que reproduz a trajetória armazenada) |
| Congelamento | nenhum modelo foi retreinado nesta candidata. Os candidatos confirmatórios (`CIENTIFICA/11`) ficam congelados até a próxima origem independente |

## 4. Restrições científicas (parecer `10`)

- Nenhum modelo é homologado. A regra pede 3 origens independentes por horizonte, e só há 2, sem vintage comprovada.
- Choques comuns por distribuidora e ano: a taxa de crescimento anual não é bem prevista. Ganho de WAPE sobre o estoque não demonstra previsão de crescimento.
- Conservador e Agressivo são hipóteses de crescimento extremo observado na própria série, **não intervalos de confiança**.

## 5. Regras de plausibilidade e de apresentação

- Portão de plausibilidade: o índice registra 255 cenários bloqueados (`resumo.cobertura_previsao.cenarios_extremos_bloqueados`) = 243 cenários extremos de séries projetadas com estado `BLOQUEADO` + 12 cenários (3 × 4) das séries bloqueadas inteiras. Há ainda 25 cenários corrigidos (marcados com \*) e 4 séries inteiras bloqueadas (`BLOQUEIO_PLAUSIBILIDADE`). O valor original fica só no artefato de auditoria.
- Nenhum extremo é publicado sem o Moderado. As séries parciais ficam rotuladas como PARCIAL, com o motivo.
- **Agregados** (grupo econômico e nacional): só a soma do Moderado de toda distribuidora com o Moderado publicado e âncora 2025 (um extremo bloqueado não tira a distribuidora da soma), com a cobertura e a lista das distribuidoras fora da soma, cada uma com o motivo (diretriz 5). A soma dos extremos individuais não aparece como cenário.
- Contagens são inteiras e nenhuma ausência é preenchida com zero.
- Séries com âncora anterior a 2025 (109) ficam fora dos totais. Os 360 registros de sucessão societária (12 códigos de distribuidora × 30 combinações) não têm perímetro próprio.

## 6. Cobertura

No produto interno (30 combinações):
- 2.484 séries com os 15 valores (5 anos × 3 cenários) e 219 com o Moderado e um extremo bloqueado;
- isso equivale a 72,6% das 3.420 combinações e a 89,1% das aplicáveis.

**No escopo público (25 combinações), que é o que seria publicado:**
- 2.191 séries com os 15 valores e 192 com o Moderado e um extremo bloqueado; 4 séries bloqueadas inteiras;
- isso equivale a 76,9% das 2.850 combinações e a 91,8% das aplicáveis (2.388, excluídas as não aplicáveis e as de sucessão societária);
- 220 cenários extremos bloqueados e 20 corrigidos;
- 102 de 114 distribuidoras têm alguma projeção. As outras 12 são códigos de sucessão societária, listados com o motivo no próprio laboratório.

Todos os totais nacionais são PARCIAIS e informam o que ficou fora.

## 7. Texto público (aplicado na candidata)

> "Os cenários apresentados são simulações condicionais produzidas a partir do histórico disponível. Não representam previsões cientificamente homologadas nem intervalos probabilísticos de confiança. A cobertura, as restrições e os erros retrospectivos são informados por métrica."

Onde aparece:
- no cabeçalho do laboratório (`motor-v2-aviso`);
- na chamada da página Previsões;
- na Metodologia (`metodologia-motor-v2-aviso`), junto com a nomenclatura oficial (observado, derivado, validação retrospectiva restrita, experimental, não homologável);
- no tooltip dos anos projetados (versão curta);
- na coluna `aviso` de toda linha projetada dos CSVs, por distribuidora e por grupo.

## 8. Riscos residuais

1. Um leitor pode tomar uma trajetória Moderada como previsão, apesar dos avisos. Mitigação: aviso em todas as superfícies e nenhum intervalo de confiança.
2. Os números do Motor V2 diferem dos do motor de cenários publicado para a mesma métrica, porque os modelos e as coortes são diferentes. Mitigação: o laboratório fica separado e diz explicitamente que os números não são intercambiáveis.
3. A ponte cadastral Celesc 2023 está aplicada no painel derivado (experimental, não homologada). Mitigação: nota na série da Celesc.
4. O Safari em iPhone físico não foi testado.
5. Não há comparação externa (EPE/ANEEL) versionada.

## 9. Critérios de retirada (depois de uma eventual publicação)

O Motor V2 sai da produção, voltando o portão ao estado fechado num deploy autorizado, se ocorrer qualquer um destes:
- valor bloqueado exibido como previsão;
- contagem fracionária ou negativa;
- agregado de extremos apresentado como cenário;
- divergência entre a tela, o CSV e o produto;
- uso público dos números como previsão oficial;
- defeito na série de uma distribuidora apontado pela própria distribuidora ou por especialista.

## 10. Evidências exigidas antes da decisão

- CI verde no commit exato da candidata e a bateria local registrada em `09_EVIDENCIAS_RC_1_1.md`.
- Inspeção do preview pelo checklist `05`, incluindo a seção 11 (Laboratório Motor V2) e o Safari em iPhone físico.
- Revisão independente (Codex) sem achado crítico aberto.
- Termo de engenharia `04` decidido, com o adendo da RC 1.1.

## 10-A. Procedimento de publicação, se autorizada

Nada abaixo foi executado. Cada passo é uma ação humana ou depende de autorização específica.

1. Decisão favorável nesta seção 11, com as assinaturas.
2. Decisão do termo `04` sobre a RC 1.1 e merge autorizado da candidata `pub/motor-v2-experimental-20261130` na branch de produção.
3. Na Vercel, ambiente **Production**: definir `MOTOR_V2_PUBLICACAO=experimental-termo-08`. Nenhum outro valor abre o portão, e o valor não tem efeito em preview nem em build local sem `VERCEL_ENV=production`.
4. Deploy de produção autorizado. O portão gera o perfil público e a interface mostra "Experimental" (nunca "homologação").
5. Verificação pós-publicação: os mesmos testes de `e2e/motor-v2-publico.spec.ts` contra o domínio público e o hash dos arquivos servidos comparado ao da evidência local.

**Retirada:** remover a variável e fazer novo deploy autorizado. A build volta ao portão fechado, verificada pelo CI e por `e2e/portao-producao.spec.ts`.

## 11. Decisões (preenchimento humano)

| Questão | Decisão |
|---|---|
| Disponibilizar o Motor V2 ao público como experimental, no escopo da seção 2 | [ ] autorizar após as evidências da seção 10    [ ] não autorizar    [ ] autorizar com escopo diferente (descrever) |
| Horizontes exibidos | [ ] 2026–2030 com rótulo "não homologável" em 2027–2030    [ ] só 2026 |
| Texto público da seção 7 | [ ] aprovado    [ ] aprovado com alteração (descrever) |
| Agregados só com o Moderado (diretriz 5) | [ ] confirmar    [ ] outra regra (descrever) |

| Papel | Nome / organização | Decisão e ressalvas | Data / assinatura |
|---|---|---|---|
| Responsável técnico do motor | | | |
| Revisor estatístico independente | | | |
| Especialista do setor elétrico | | | |
| Responsável pela publicação | | | |

Nenhuma marcação acima foi preenchida.

## 12. Recomendações técnicas para a decisão (01/12/2026)

São recomendações do responsável técnico pela preparação. **Não são decisões nem assinaturas.**

| Questão da seção 11 | Recomendação técnica |
|---|---|
| Disponibilizar ao público | Autorizar **futuramente**, somente como laboratório experimental, no escopo da seção 2, depois das evidências da seção 10 (inspeção humana e Safari em iPhone físico) |
| Horizontes exibidos | 2026–2030 como **cenários condicionais não homologados**; 2027–2030 rotulados não homologáveis com a evidência atual |
| Texto público | Manter o texto da seção 7 e as restrições científicas do parecer `10` |
| Agregados | Somente o Moderado (diretriz 5), com cobertura e distribuidoras fora da soma |
| Escopo da primeira publicação | Excluir consumidores reconciliados e todas as métricas em kVA |
| O que **não** deve ser declarado | Homologação científica de qualquer modelo do Motor V2; a validação retrospectiva restrita das sete métricas do motor publicado não se estende ao Motor V2 |
