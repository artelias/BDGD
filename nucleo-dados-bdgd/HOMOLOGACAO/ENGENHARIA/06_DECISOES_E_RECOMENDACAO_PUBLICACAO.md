# 06 — Decisões pendentes e recomendação sobre a publicação em produção

## Atualização de 30/11/2026 (lê-se antes do restante, que descreve 04/11/2026)

- **A produção mudou.** Desde 30/11/2026 ela serve `6e9ed95` (PR #23), que contém a RC 1.0 (`dba5fdf`). A RC 1.0 foi publicada **sem** a inspeção do checklist `05` e **sem** a decisão do termo `04`. O registro completo, com a verificação byte a byte da produção, está em `07_REGULARIZACAO_PUBLICACAO_6E9ED95.md`. Essa publicação não é aceite retroativo.
- **Decisão 5 abaixo (caminho de publicação):** na prática foi a opção (b), a promoção de um deployment de preview, sem merge. A pilha de PRs (#23 → #22 → #17 → …) continua aberta. A branch de produção da Vercel segue indefinida.
- **Decisão 3 (totais dos extremos no Motor V2):** foi adotada como diretriz técnica a recomendação B: agregados só com o Moderado. Está implementada na candidata RC 1.1 (abaixo).
- **Decisão 4 (Motor V2 em produção):** a decisão foi separada no termo `08_TERMO_PUBLICACAO_EXPERIMENTAL_MOTOR_V2.md`, com escopo, texto público, riscos e critérios de retirada. O portão continua fechado.
- **Candidata RC 1.1** (`rc/1.1-20261130`): Laboratório Motor V2 em rota própria, aviso público aplicado, agregados só com o Moderado e evidências em `09_EVIDENCIAS_RC_1_1.md`. Não está autorizada para produção.

### Diretrizes técnicas adotadas para preparar o produto (não são homologações assinadas)

Origem: a matriz de decisões de engenharia (minuta entregue pelo responsável) e as diretrizes da missão de 30/11/2026. Cada linha diz onde a diretriz está no código ou nos dados. Nenhum dado oficial foi alterado.

| # | Diretriz | Implementação verificada | Conflito com a evidência |
|---|---|---|---|
| 1a | Ponte cadastral Celesc 2023 só na camada experimental, preservando os originais | `motor_v2/nacional/municipios.py` + `preparar.py`: ponte aplicada só no painel derivado do Motor V2; os arquivos brutos ficam inalterados. O produto público (`motor_cenarios`) continua excluindo o caso (parecer `10`, limitação 4). O laboratório mostra a nota na DIST 5697 (`notasDecisoesV2`) | nenhum |
| 1b | Competências não anuais: estoque elegível com data-base válida e ressalva; transições com ruptura excluídas | `motor_v2/nacional/elegibilidade.py` e `distribuidora.py`: `INTERVALO_NAO_ANUAL` não torna o estoque inelegível; a ressalva é `intervalo_base_nao_anual`, e transições com ruptura ficam fora | nenhum |
| 1c | Sucessão societária por eventos oficiais; incorporação não conta como crescimento | estado `SUCESSAO_SOCIETARIA` (360 registros, sem valores, fora dos totais) | nenhum |
| 2 | Consumidores reconciliados como referência interna | o produto público não muda. No Motor V2, a série `consumidores_reconciliado` vem rotulada como referência interna e fica **fora** do escopo proposto no termo `08` | nenhum |
| 3 | TUC 570: equipamento e instalação separados, sem substituição silenciosa | `motor_v2/nacional/potencia.py` e `potencia_b.py`: a série `trafo_forca_kva` usa o equipamento (EQ); a instalação (UN) fica só na auditoria de concordância. O laboratório mostra a nota, e o kVA fica fora do escopo proposto | nenhum |
| 4 | Reguladores: potência nominal × passante, sem agregados incompatíveis | variantes `reguladores_kva_propria` e `_passante` separadas; `SEM_SEMANTICA_FISICA_HOMOGENEA` em 33 registros; `somaGrupo` retorna `NAO_SOMAVEL`; sem total nacional | nenhum |
| 5 | Totais nacionais: só o Moderado, com cobertura; extremos não são cenário nacional | `MotorV2Previsoes.tsx`: o total nacional e o agregado de grupo mostram só o Moderado; o CSV de grupo só tem o Moderado; o diagnóstico da soma dos extremos fica só no produto de auditoria (`agregado_extremos`). Coberto por teste unitário e E2E | o termo `04` (ressalva 2) descrevia a opção C. A RC 1.1 passa à opção B |

---


## Situação

- **Produção atual:** deploy de 28/10/2026 (`74190e2`). Ela **não contém** as correções da RC 1.0:
  - contagens inteiras;
  - tema do mapa;
  - lateral;
  - completude dos cenários e regra "extremo só com Moderado";
  - portão de plausibilidade;
  - P2 de hidratação;
  - painel único de cenários (PR #21).
- **RC 1.0:** branch `rc/1.0-20261101`, PR #22 em rascunho. As baterias e o CI estão em `02_EVIDENCIAS_TESTES.md`.

## Recomendação

**Publicar a RC 1.0 em produção como produto de dados com cenários experimentais**, depois de três condições, nesta ordem:
1. inspeção do preview pelo checklist `05`, **sem falha crítica**; falhas maiores corrigidas ou aceitas por escrito;
2. CI verde no SHA a publicar (web com E2E completo e sintético);
3. decisão humana no termo `04`.

Fundamento:
- a RC corrige defeitos **visíveis e já em produção** (decimais em contagens, mapa, cenários incompletos sem explicação, cenários extremos implausíveis), sem alterar números observados;
- os cenários públicos (`motor_cenarios`) vêm rotulados como "simulação condicional, sem validação científica independente". Cada série mostra se é completa ou parcial, com o motivo, e nenhum cenário ausente é preenchido;
- o parecer científico (branch `homologacao/cientifica-20261103`) classifica as previsões de 2026–2030 como **não homologáveis com a evidência atual** nos horizontes de 2 a 5 anos. Isso é compatível com publicação **experimental rotulada**, não com publicação como previsão validada.

**O que não publicar:**
- **Motor V2** (projeções por distribuidora do motor nacional): continua atrás do portão de homologação. A produção não o mostra (o CI reprova a build de produção que o expuser). Publicá-lo exige uma decisão própria;
- modelos do piloto granular e da otimização: registros experimentais, fora do produto.

## Decisões que dependem de você

| # | Decisão | Opções | Recomendação |
|---|---|---|---|
| 1 | Aceite funcional do preview | seguir / corrigir | inspecionar pelo checklist 05 |
| 2 | Aceite de engenharia | aceito / aceito com ressalvas / reprovado (termo 04) | aceito com ressalvas, se o item 1 não tiver falha crítica |
| 3 | Totais nacionais de Conservador/Agressivo no Motor V2 (soma dos extremos individuais) | manter rotulados / mostrar só o Moderado nacional | só afeta a homologação enquanto o Motor V2 não for para a produção |
| 4 | Publicar o Motor V2 em produção | sim / não | **não nesta versão** (experimental, não homologado) |
| 5 | Caminho de publicação da RC | (a) merge da pilha #22 → #17 → … até a branch de produção da Vercel; (b) promoção do deployment de preview do SHA aprovado | definir a branch de produção. Hoje a produção veio de `feat/metodologia-modelos-por-empresa-20261028`, não da `main`, que só tem o diagrama inicial |
| 6 | PR #15 (implementação concorrente da limpeza de UX) | fechar como superado / manter | fechar como superado |
| 7 | Pontes cadastrais: renumeração de conjuntos (15–17 DIST), Celesc 2023, DIST 7019 | homologar / manter excluídas | processo próprio; hoje elas ficam excluídas sem imputação |
| 8 | Deriva como Moderado da rede BT | nova comparação independente / manter `ridge_painel` | nova comparação na próxima competência (candidato 3 de `11_CANDIDATOS_CONFIRMATORIOS.md`) |
| 9 | Homologação científica | assinaturas do parecer 10 | não assinar homologação para 2026–2030 com a evidência atual |
| 10 | Safari em iPhone físico | inspecionar no item 8 do checklist / aceitar o risco | inspecionar |
