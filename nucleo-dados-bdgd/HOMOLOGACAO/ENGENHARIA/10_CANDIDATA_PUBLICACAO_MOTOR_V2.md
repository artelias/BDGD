# 10 — Candidata de publicação experimental do Motor V2

> **Nada aqui autoriza publicação.** Esta candidata deixa o Laboratório Motor V2 tecnicamente pronto para uma publicação **experimental**. A publicação depende do aceite humano dos termos `04` e `08`. O portão de produção continua fechado, e a produção (`6e9ed95`) não foi alterada.

## 1. Identificação

| Campo | Valor |
|---|---|
| Branch | `pub/motor-v2-experimental-20261130`, criada de `d5216a2` (tag `rc-1.1-20261130-final`, preservada) |
| Commits | `4aa7fa8` Next.js 16.4.6 · `8f70e76` perfil público · `469673b` E2E da publicação autorizada · `ba0ae21` achados do Codex · `31a92fc` termos 04/08 · `0e2caa6` e `1326a29` ressalvas do Codex · `c0746f1` espera no E2E · commit final = este documento (só documentação) |
| SHA de código validado | `c0746f1`. A bateria completa rodou em `0e2caa6`. Depois só mudaram o filtro do índice (perfil gerado **idêntico byte a byte**, 115 de 115 arquivos) e uma espera num teste; as baterias afetadas foram repetidas em `c0746f1` |
| PR, CI e preview | no PR da branch, com o SHA final |
| Produção | `6e9ed95`, `dpl_8fLms7Za1Zwten4SSX58FbJxCuhn`, inalterada |

## 2. Filtragem pública (termo 08, seção 2)

O portão **nunca** copia o produto interno `web/data-motor-v2/`. Aberto, gera em `public/data/motor-v2/` o perfil `publicacao-experimental-termo-08/1` (`web/scripts/motor-v2-publico.mjs`). A filtragem vale para os arquivos servidos e as rotas públicas, e não só para a tela.

| Regra | Implementação | Prova |
|---|---|---|
| Só as 25 combinações de contagem e km | lista **fechada** `INCLUIDAS` (filtro) e `COMBINACOES_PUBLICAS` (interface); combinação desconhecida fica fora | Vitest e E2E: 114 arquivos × 25 séries; seletor com 25 opções |
| Sem consumidores reconciliados e sem kVA | fora da lista; a interface recusa arquivo que os contenha | Vitest, E2E e CI: nenhum `potencia_kva`, `consumidores_reconciliado` ou `"objetivo":"consumidores"` servido |
| Cenário bloqueado sem valor nem taxa | `cenarios` null; `g`, `g_pub` e `crescimento_log1p` do cenário não publicado nulos; motivos sem taxa numérica | Vitest compara com o produto interno: a taxa original (precisão total) não aparece em nenhum arquivo |
| Corrigido sem o original | `g` = taxa publicada; sem evidências quantitativas nem transições atípicas | Vitest e CI |
| Sem covariável que revele série excluída | `valor_na_ancora` nulo (log de consumidores revelava a série) | Vitest reproduz o caso apontado pelo Codex (DIST 2381) |
| Agregados só do Moderado | `total_2030`, `n_series_total` e `agregado_extremos` não são servidos | Vitest, E2E e CI |
| Cobertura e exclusões declaradas | `escopo_publico` no índice: incluídas, excluídas com motivo e 12 distribuidoras sem projeção (sucessão societária) | painel "Escopo desta publicação experimental" no laboratório |
| Campo novo do exportador não vaza | listas de permissão em todos os objetos, inclusive os aninhados do índice | Vitest injeta campos e chaves extras (texto, objeto e número) |

**Cobertura no escopo público:**
- 2.191 de 2.850 séries com os três cenários (76,9%; 91,8% das aplicáveis);
- 192 só com o Moderado e um extremo bloqueado;
- 4 bloqueadas inteiras;
- 102 de 114 distribuidoras com alguma projeção.

**Limite declarado (não resolvível sem esconder dado público):**
- O histórico observado é dado público da BDGD, e a regra dos extremos é publicada na Metodologia. Quem reaplicar a regra ao histórico recalcula a taxa extrema de um cenário bloqueado.
- Da mesma forma, os totais dos extremos podem ser obtidos somando os extremos por distribuidora, que a diretriz 5 manda manter por distribuidora.
- O perfil não **serve** nem **apresenta** esses valores como cenário. O índice registra isso nas limitações.

## 3. Portão de publicação

`web/scripts/motor-v2-modo.mjs` é a regra única, usada por `next.config.mjs` e pelo portão:

| Ambiente | Resultado |
|---|---|
| Build local sem variáveis, ou produção da Vercel sem autorização | **fechado** (CI e `e2e/portao-producao.spec.ts`) |
| Produção da Vercel com `NEXT_PUBLIC_MOTOR_V2=homologacao` | **fechado** (corrigido após o Codex; o projeto na Vercel não tem nenhuma variável configurada, então isso nunca esteve exposto) |
| Preview da Vercel ou `NEXT_PUBLIC_MOTOR_V2=homologacao` | homologação: perfil público, rótulo "Homologação" |
| Produção com `MOTOR_V2_PUBLICACAO=experimental-termo-08` | publicação: o mesmo perfil, rótulos "Experimental" (nunca "homologação"). Só depois da decisão do termo 08 (seção 10-A) |

## 4. Atualização de segurança do Next.js

- **Avisos:** sete avisos GHSA (moderados) afetam `next` 16.0.0–16.4.4: cache com `use cache` e `unstable_cache`, otimização de imagens (SVG), cookies HttpOnly em rotas Edge, injeção de resposta em auto-hospedagem e shells de fallback.
- **Aplicabilidade real ao dashboard:** baixa. O portal é exportação estática (`output: "export"`), sem servidor, sem rotas Edge, sem `use cache`, sem cookies e com `images.unoptimized`. Mesmo assim, a versão afetada estava no build da produção.
- **Atualização:** `next` e `eslint-config-next` 16.4.2 → **16.4.6** (correção a partir de 16.4.5; 16.4.6 é a última do mesmo ramo, de 09/11/2026). O lockfile alinha `@next/env`, `@next/eslint-plugin-next` e os `@next/swc-*`. Nenhum outro pacote foi alterado (confirmado pelo Codex).
- **`npm audit --omit=dev`: 0 vulnerabilidades** (antes: 1 moderada, `next`).
- **Restante:** 9 avisos moderados só na cadeia de lint (`minimatch` via ESLint/typescript-eslint, dev, pré-existentes, fora do bundle). Não foram atualizados, para não mexer em pacotes sem relação com o comunicado.

## 5. Testes no SHA de código

| Bateria | Resultado |
|---|---|
| `npm ci` limpo, Node 24 local; CI em Node 22 | OK |
| ESLint e TypeScript | 0 erros |
| Vitest | **245/245** em `0e2caa6` e em `c0746f1` (12 testes novos de perfil público e portão). Na primeira execução em `c0746f1`, o teste de confiabilidade "IP + IND" (não alterado, prazo padrão de 5 s) estourou o tempo com 5,9 s; a repetição passou 245/245 |
| Build de produção + verificações do portão (mesmas do CI) | 5/5 OK |
| E2E da build de produção (portão hidratado no navegador) | 1/1 |
| Build de publicação autorizada simulada (local, nada publicado) + E2E do perfil e dos rótulos | 2/2 (desktop e celular) |
| Build de homologação limpa + verificações do perfil público | 5/5 OK |
| Playwright completo (desktop, Android, iPhone estreito emulado) | **367 passaram, 1 falhou e 1 foi pulado** em `0e2caa6` (38,7 min). A falha era uma corrida no teste novo do perfil (lia o seletor antes de o índice carregar), corrigida em `c0746f1`. O pulado é o E2E da publicação autorizada, que só roda contra aquela build |
| Specs do Motor V2 no SHA final (`motor-v2`, `motor-v2-publico`, `release-correcoes`), build de homologação limpa | **24/24** |
| Portão de produção no SHA final (build + E2E) | OK, 1/1 |

Evidências locais: `D:\Claude\BDGD_FINAL\pub\evidencias\local_0e2caa6\` e `local_c0746f1\`, incluindo o hash SHA-256 de cada arquivo do perfil, usado para conferir o preview.

## 6. Revisão independente (Codex CLI, somente leitura, sem rede)

| Rodada | Escopo | Veredito |
|---|---|---|
| 1 | `d5216a2..469673b`: filtragem, dados sensíveis, portão, segurança, avisos, regressões | **REPROVADO**: 3 ALTOS (produção abria com `NEXT_PUBLIC_MOTOR_V2=homologacao`; extremos reconstruíveis pelas evidências; consumidores em `valor_na_ancora`) e 1 MÉDIO (lista de permissão rasa). Atualização de segurança: sem achados |
| 2 | `469673b..ba0ae21` | **APROVADO COM RESSALVAS**: 1 e 3 resolvidos; 2 = limite declarado; 4 parcial |
| 3 | `ba0ae21..0e2caa6` | **APROVADO COM RESSALVAS**: 4 parcial (chave numérica extra) |
| 4 | `0e2caa6..1326a29` | **APROVADO**: item 4 resolvido, sem regressão nem achados novos |

Pareceres: `D:\Claude\BDGD_FINAL\pub\revisao_codex_pub*.md`.

## 7. Checklist humano reduzido

Só o que a automação **não** comprova. O resto (HTTP, console, rolagem, valores da tela contra os arquivos, CSV, filtros, hashes, rótulos e portão) está coberto pelos testes e pela inspeção automatizada do preview.

| # | Item | Como | Resultado |
|---|---|---|---|
| H1 | Safari em iPhone físico: laboratório, seletores, gráfico, tabela com rolagem, download do CSV | abrir o preview no aparelho | |
| H2 | Leitura do aviso público e do painel de escopo: entende-se que são simulações, não previsões? | leitura por alguém fora do projeto | |
| H3 | Plausibilidade setorial de 3 a 5 séries de distribuidoras conhecidas | especialista do setor elétrico | |
| H4 | Nenhum texto sugere homologação científica ou oficialidade ANEEL | leitura do laboratório, da Metodologia e de um CSV | |
| H5 | Leitores de tela (NVDA ou VoiceOver) no grupo de cenários e nas tabelas | inspeção de acessibilidade | |
| H6 | Checklist `05`, seções 1–10, para a RC 1.1 (a base desta candidata) | inspeção do preview | |

## 8. Decisões e assinaturas necessárias

Nenhuma foi tomada. Os campos ficam nos próprios termos:
1. **Termo 04, seção 9:** regularizar a RC 1.0 publicada (recomendação) ou pedir rollback; aceitar a RC 1.1 com ressalvas, condicionado à inspeção.
2. **Termo 08, seção 11**, com as quatro assinaturas: publicar o Motor V2 como experimental no escopo da seção 2; horizontes; texto público; agregados só do Moderado.
3. **Parecer científico 10:** assinaturas. A recomendação é não homologar 2026–2030 com a evidência atual.
4. **Responsável pela publicação:** merge autorizado, variável `MOTOR_V2_PUBLICACAO` na produção e deploy (termo 08, seção 10-A).

## 9. GO / NO-GO técnico

| Componente | Decisão técnica | Fundamento |
|---|---|---|
| Candidata de publicação para homologação (preview) | **GO** | testes verdes no SHA de código, Codex sem achado aberto e perfil público comprovado |
| Motor V2 em produção | **NO-GO até o aceite** | depende do termo 08 assinado, da inspeção H1–H6 e do termo 04. Tecnicamente pronto: a publicação é uma variável e um deploy, ambos humanos |
| Next.js 16.4.6 | **GO** para entrar com a próxima publicação autorizada | corrige os avisos; produção atual continua em 16.4.2 até um deploy autorizado |
| Produção atual `6e9ed95` | **manter** | sem defeito crítico; a regularização depende do termo 04 |
