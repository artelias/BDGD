# NUC-46/47 — consultas nacionais por resultados pré-calculados (Preview B, 02–03/12/2026)

Branch `perfgeo/nuc46-50` (a partir de `254146b`, head do Preview A) · sem merge e sem produção · Preview A (PR #36) inalterado.

## 1. Problema medido

Na linha de base (build de homologação do commit `254146b`, 4G simulada, cache desligado), "Analisar por" Subestação,
Alimentador ou Conjunto no Brasil baixava os 99 cubos territoriais do conceito (110 JSON, 32,8 MB) e os reduzia no navegador:
34 s no desktop e 37,5 s no celular. Medidores por município ou por subestação: 102 JSON, 28 MB, 30–32 s.

## 2. O que foi feito

| Peça | Como | Garantia de resultado idêntico |
|---|---|---|
| Projeções nacionais materializadas (NUC-46) | `etl/bdgd2025/97_projecoes_territoriais.py`: por conceito, um arquivo por agrupamento — SUB, CTMT, CONJ, município — com as dimensões-base e de cartões dos itens do menu; variante com localização (Urbana/Rural) para SUB, CONJ e município. Cada arquivo guarda, por DIST, o bloco que `reduzirTerritorial()` produzia no navegador. 11 conceitos, 77 arquivos, 49,5 MB no repositório | Geração: soma de cada medida por DIST = arquivo completo (0 divergências). `tests/projecoes-territoriais.test.ts`: cada bloco é **idêntico** (linhas, códigos, ordem, rótulos) ao reduzido do arquivo por DIST nas 99 DISTs; sha256 da origem no manifesto (projeção defasada reprova) |
| Não materializar combinações às cegas | Plano por consulta: agrupamento × (recorte-base do item ∪ cartões) [× localização]. Combinação fora do plano (ex.: uma característica técnica a mais no Brasil) segue pelo caminho por DIST, correto e mais lento | E2E "combinação fora do plano" confere com a soma independente |
| Frontend (NUC-47) | `useTerritorial` baixa UM arquivo por conceito e junta os blocos das DISTs do escopo com o mesmo `mesclarTerritorial()`; grupos (2 a 12 DISTs) também usam a projeção quando ela cobre as dimensões; o carregamento espera o conceito (antes, 8 cubos completos eram baixados e descartados) | E2E `nuc46-projecoes` e `nuc38-brasil`: Top 10, contagem e valores = soma independente dos 99 arquivos publicados; nenhum cubo por DIST baixado |
| Lista de municípios | `territorial/municipios.json` (244 KB, `web/scripts/gera-municipios.mjs`) no lugar de baixar `conceitos/consumidores.json` (1,7 MB) e ordenar 5.570 nomes no navegador | `tests/municipios-lista.test.ts`: igual à função do app (códigos, rótulos, UF, DISTs e ordem) |

Rankings, percentuais, tabelas e CSV continuam calculados pelas mesmas funções sobre o resultado pré-calculado (soma por
subestação/alimentador/conjunto/município já feita); no navegador resta ordenar as categorias e aplicar filtros de categoria.
Nada é aproximado, amostrado ou truncado; nenhuma API de agregação em tempo de execução.

## 3. Antes × depois (mesmo script, rede, CPU, cache e servidor; mediana de 3 aberturas a frio)

Tabelas completas: `saida_nuc46/COMPARATIVO_NUC46_47.md` (sem compressão, mesmo ambiente da linha de base) e
`COMPARATIVO_NUC46_47_gzip.md` (gzip no servidor local, como a CDN da Vercel serve o Preview).

## 4. Medidores (NUC-38, publicado neste Preview)

Território do medidor pelo `EQME.UC_UG` e, só quando ele não casa, pelo ponto de acoplamento `EQME.PAC` classificado:
PAC_UNICO e PAC_CONCORDANTE atribuem território; PAC_AMBIGUO mantém AMBIGUO no atributo divergente; SEM_VINCULO segue sem vínculo.
99/99 DISTs, 105.036.802 medidores reconciliados (soma das vias = total de EQME em cada DIST).
