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

Ambiente: build de homologação de `254146b` (antes) e da branch (depois), servidos pelo mesmo servidor estático local;
Playwright + CDP; 4G simulada (9/1,5 Mbps, 60 ms); cache desligado; desktop 1440×900 (CPU 1×) e celular 390×844 (CPU 4× mais
lenta). "Rede JSON" = do primeiro pedido de JSON ao último JSON recebido; "Render" = layout + recálculo de estilo.

### 3.1 Sem compressão (mesmo ambiente da linha de base de 02/12)

| Perfil | Cenário | Tempo antes (s) | Tempo depois (s) | Ganho | JSONs antes → depois | MB JSON antes → depois | MB total antes → depois | Requisições antes → depois | Rede JSON (s) | CPU script (s) | Render (s) | Heap JS (MB) | ok |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| desktop | abrir-explorar-brasil | 4,3 | 4,2 | 1,0× | 3 → 3 | 1,67 → 1,67 | 4,33 → 4,33 | 70 → 70 | 2,6 → 2,3 | 0,29 → 0,29 | 0,51 → 0,54 | 18,8 → 19,0 | sim |
| desktop | municipio-brasil | 5,0 | 4,4 | 1,1× | 4 → 5 | 1,72 → 1,96 | 4,10 → 4,62 | 70 → 72 | 3,1 → 2,6 | 0,34 → 0,35 | 0,55 → 0,56 | 14,3 → 20,2 | sim |
| desktop | analisar-por-subestacao-brasil | 34,3 | 5,5 | 6,2× | 110 → 5 | 32,83 → 2,50 | 35,49 → 5,67 | 177 → 74 | 32,4 → 3,2 | 0,40 → 0,37 | 0,64 → 0,60 | 71,7 → 19,4 | sim |
| desktop | top10-menores-subestacao | 34,4 | 5,3 | 6,5× | 110 → 5 | 32,83 → 2,50 | 36,00 → 5,42 | 179 → 73 | 32,6 → 3,3 | 0,40 → 0,35 | 0,64 → 0,54 | 67,8 → 18,2 | sim |
| desktop | analisar-por-alimentador-brasil | 34,5 | 7,0 | 4,9× | 110 → 5 | 32,83 → 3,69 | 35,24 → 6,11 | 176 → 71 | 32,4 → 4,6 | 0,59 → 0,56 | 0,56 → 0,58 | 79,6 → 54,2 | sim |
| desktop | analisar-por-conjunto-brasil | 34,2 | 4,8 | 7,2× | 110 → 5 | 32,83 → 2,07 | 36,00 → 4,73 | 179 → 72 | 32,3 → 2,9 | 0,40 → 0,31 | 0,60 → 0,53 | 95,0 → 14,6 | sim |
| desktop | urbana-por-subestacao-brasil | 34,3 | 5,6 | 6,1× | 110 → 5 | 32,83 → 2,72 | 35,49 → 5,38 | 177 → 72 | 32,4 → 3,5 | 0,41 → 0,40 | 0,62 → 0,58 | 74,4 → 18,3 | sim |
| desktop | grupo-energisa-por-subestacao | 7,7 | 5,0 | 1,6× | 12 → 5 | 5,18 → 2,50 | 7,60 → 5,16 | 78 → 72 | 5,6 → 3,3 | 0,58 → 0,27 | 0,51 → 0,51 | 62,5 → 17,9 | sim |
| desktop | inventario-nacional-subestacoes | 4,3 | 4,4 | 1,0× | 4 → 4 | 1,65 → 1,70 | 3,71 → 3,76 | 65 → 65 | 2,5 → 2,5 | 0,34 → 0,40 | 0,53 → 0,60 | 15,1 → 15,4 | sim |
| desktop | medidores-por-municipio-brasil | 30,2 | 4,1 | 7,4× | 102 → 5 | 28,08 → 1,28 | 31,25 → 3,95 | 171 → 72 | 28,3 → 2,4 | 0,40 → 0,28 | 0,48 → 0,46 | 21,3 → 15,0 | sim |
| desktop | medidores-por-subestacao-brasil | 30,1 | 3,8 | 8,0× | 102 → 5 | 28,08 → 1,23 | 31,25 → 3,65 | 171 → 71 | 28,2 → 2,1 | 0,39 → 0,28 | 0,47 → 0,44 | 34,0 → 14,7 | sim |
| desktop | matriz | 2,8 | 2,7 | 1,0× | 2 → 2 | 0,81 → 0,81 | 2,86 → 2,87 | 63 → 63 | 1,9 → 1,9 | 0,24 → 0,24 | 0,50 → 0,46 | 10,8 → 10,9 | sim |
| celular | abrir-explorar-brasil | 5,5 | 5,6 | 1,0× | 3 → 3 | 1,67 → 1,67 | 3,90 → 3,90 | 45 → 45 | 2,6 → 2,6 | 0,77 → 0,75 | 1,24 → 1,46 | 17,3 → 17,1 | sim |
| celular | municipio-brasil | 11,3 | 5,7 | 2,0× | 5 → 5 | 3,37 → 1,96 | 6,10 → 4,19 | 49 → 47 | 4,1 → 2,9 | 5,58 → 0,86 | 1,46 → 1,50 | 20,3 → 19,0 | sim |
| celular | analisar-por-subestacao-brasil | 37,5 | 7,0 | 5,4× | 110 → 5 | 32,83 → 2,50 | 35,06 → 4,73 | 152 → 47 | 34,3 → 3,5 | 1,16 → 0,87 | 1,55 → 1,56 | 44,9 → 17,0 | sim |
| celular | top10-menores-subestacao | 37,7 | 7,2 | 5,2× | 110 → 5 | 32,83 → 2,50 | 35,06 → 4,73 | 152 → 47 | 34,1 → 3,6 | 1,30 → 1,02 | 1,67 → 1,68 | 70,0 → 17,1 | sim |
| celular | analisar-por-alimentador-brasil | 37,7 | 9,2 | 4,1× | 110 → 5 | 32,83 → 3,69 | 35,06 → 5,68 | 152 → 47 | 34,1 → 4,7 | 1,64 → 1,63 | 1,49 → 1,35 | 61,3 → 54,1 | sim |
| celular | analisar-por-conjunto-brasil | 37,6 | 6,4 | 5,8× | 110 → 5 | 32,83 → 2,07 | 35,06 → 4,30 | 152 → 47 | 34,4 → 3,4 | 1,18 → 0,88 | 1,72 → 1,54 | 42,5 → 14,8 | sim |
| celular | urbana-por-subestacao-brasil | 37,5 | 7,3 | 5,1× | 110 → 5 | 32,83 → 2,72 | 35,06 → 4,95 | 152 → 47 | 34,2 → 3,8 | 1,01 → 1,08 | 1,95 → 1,74 | 48,6 → 18,4 | sim |
| celular | grupo-energisa-por-subestacao | 9,5 | 6,2 | 1,5× | 12 → 5 | 5,18 → 2,50 | 7,41 → 4,73 | 54 → 47 | 5,9 → 3,5 | 1,55 → 0,70 | 1,31 → 1,26 | 56,6 → 16,7 | sim |
| celular | inventario-nacional-subestacoes | 5,9 | 6,2 | 1,0× | 4 → 4 | 1,65 → 1,70 | 3,27 → 3,33 | 40 → 40 | 3,0 → 3,0 | 0,88 → 1,01 | 1,65 → 1,59 | 14,7 → 15,0 | sim |
| celular | medidores-por-municipio-brasil | 32,2 | 5,3 | 6,1× | 102 → 5 | 28,08 → 1,28 | 30,31 → 3,52 | 144 → 47 | 29,8 → 2,7 | 0,83 → 0,78 | 1,06 → 1,24 | 16,1 → 14,5 | sim |
| celular | medidores-por-subestacao-brasil | 32,1 | 5,3 | 6,1× | 102 → 5 | 28,08 → 1,23 | 30,31 → 3,46 | 144 → 47 | 29,7 → 2,6 | 0,93 → 0,96 | 1,11 → 1,45 | 16,6 → 14,7 | sim |
| celular | matriz | 4,0 | 5,0 | 0,8× | 2 → 2 | 0,81 → 0,81 | 2,43 → 2,43 | 38 → 38 | 2,7 → 3,4 | 0,60 → 0,98 | 1,28 → 1,80 | 10,6 → 10,6 | sim |

### 3.2 Com gzip no servidor (como a CDN da Vercel serve o Preview)

| Perfil | Cenário | Tempo antes (s) | Tempo depois (s) | Ganho | JSONs antes → depois | MB JSON antes → depois | MB total antes → depois | Requisições antes → depois | Rede JSON (s) | CPU script (s) | Render (s) | Heap JS (MB) | ok |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| desktop | abrir-explorar-brasil | 2,0 | 2,2 | 0,9× | 3 → 3 | 0,41 → 0,41 | 1,30 → 1,30 | 72 → 72 | 0,9 → 0,9 | 0,45 → 0,45 | 0,50 → 0,51 | 19,3 → 19,4 | sim |
| desktop | municipio-brasil | 3,6 | 2,2 | 1,6× | 5 → 5 | 0,78 → 0,47 | 1,68 → 1,37 | 74 → 74 | 1,4 → 1,0 | 1,55 → 0,47 | 0,54 → 0,52 | 20,8 → 19,2 | sim |
| desktop | analisar-por-subestacao-brasil | 10,3 | 2,6 | 3,9× | 110 → 5 | 6,96 → 0,66 | 7,85 → 1,56 | 179 → 74 | 9,1 → 1,4 | 0,58 → 0,52 | 0,64 → 0,52 | 52,7 → 24,2 | sim |
| desktop | top10-menores-subestacao | 10,2 | 2,6 | 4,0× | 110 → 5 | 6,96 → 0,66 | 7,85 → 1,56 | 179 → 74 | 9,1 → 1,4 | 0,57 → 0,51 | 0,63 → 0,53 | 44,2 → 24,2 | sim |
| desktop | analisar-por-alimentador-brasil | 10,6 | 3,4 | 3,1× | 110 → 5 | 6,96 → 1,01 | 7,85 → 1,90 | 179 → 74 | 9,2 → 1,7 | 0,74 → 0,76 | 0,64 → 0,59 | 50,2 → 36,3 | sim |
| desktop | analisar-por-conjunto-brasil | 10,1 | 2,5 | 4,0× | 110 → 5 | 6,96 → 0,53 | 7,85 → 1,43 | 179 → 74 | 9,0 → 1,3 | 0,52 → 0,49 | 0,58 → 0,59 | 49,4 → 21,6 | sim |
| desktop | urbana-por-subestacao-brasil | 10,1 | 2,9 | 3,5× | 110 → 5 | 6,96 → 0,72 | 7,85 → 1,61 | 179 → 74 | 9,1 → 1,4 | 0,53 → 0,53 | 0,58 → 0,59 | 43,9 → 24,9 | sim |
| desktop | grupo-energisa-por-subestacao | 3,1 | 2,3 | 1,4× | 12 → 5 | 1,09 → 0,66 | 1,99 → 1,56 | 81 → 74 | 1,7 → 1,3 | 0,75 → 0,42 | 0,50 → 0,50 | 45,9 → 23,8 | sim |
| desktop | inventario-nacional-subestacoes | 2,3 | 2,4 | 1,0× | 4 → 4 | 0,42 → 0,45 | 0,94 → 0,97 | 65 → 65 | 1,2 → 1,2 | 0,39 → 0,40 | 0,55 → 0,58 | 15,0 → 15,4 | sim |
| desktop | medidores-por-municipio-brasil | 10,1 | 2,2 | 4,5× | 102 → 5 | 6,65 → 0,32 | 7,55 → 1,22 | 171 → 74 | 9,0 → 1,1 | 0,52 → 0,46 | 0,51 → 0,47 | 39,7 → 21,1 | sim |
| desktop | medidores-por-subestacao-brasil | 9,9 | 2,3 | 4,4× | 102 → 5 | 6,65 → 0,30 | 7,55 → 1,20 | 171 → 74 | 8,9 → 1,1 | 0,48 → 0,47 | 0,50 → 0,51 | 37,2 → 21,5 | sim |
| desktop | matriz | 1,3 | 1,4 | 0,9× | 2 → 2 | 0,16 → 0,16 | 0,68 → 0,68 | 63 → 63 | 0,7 → 0,8 | 0,24 → 0,28 | 0,44 → 0,50 | 11,0 → 11,1 | sim |
| celular | abrir-explorar-brasil | 4,1 | 3,2 | 1,3× | 3 → 3 | 0,41 → 0,41 | 1,16 → 1,16 | 47 → 47 | 1,3 → 1,2 | 1,28 → 0,92 | 1,60 → 1,35 | 18,7 → 19,1 | sim |
| celular | municipio-brasil | 8,9 | 3,4 | 2,6× | 5 → 5 | 0,78 → 0,47 | 1,53 → 1,22 | 49 → 49 | 1,6 → 1,3 | 6,03 → 1,27 | 1,41 → 1,25 | 20,0 → 20,3 | sim |
| celular | analisar-por-subestacao-brasil | 14,8 | 5,1 | 2,9× | 110 → 5 | 6,96 → 0,66 | 7,71 → 1,42 | 154 → 49 | 12,1 → 1,9 | 1,54 → 1,30 | 1,96 → 1,45 | 88,4 → 19,7 | sim |
| celular | top10-menores-subestacao | 14,7 | 4,5 | 3,2× | 110 → 5 | 6,96 → 0,66 | 7,71 → 1,42 | 154 → 49 | 11,9 → 1,8 | 1,49 → 1,10 | 1,80 → 1,42 | 52,1 → 19,9 | sim |
| celular | analisar-por-alimentador-brasil | 15,8 | 6,6 | 2,4× | 110 → 5 | 6,96 → 1,01 | 7,71 → 1,76 | 154 → 49 | 12,8 → 2,3 | 1,81 → 2,01 | 1,52 → 1,54 | 54,7 → 33,6 | sim |
| celular | analisar-por-conjunto-brasil | 14,4 | 4,5 | 3,2× | 110 → 5 | 6,96 → 0,53 | 7,71 → 1,28 | 154 → 49 | 11,7 → 1,7 | 1,40 → 1,11 | 1,62 → 1,62 | 50,1 → 17,1 | sim |
| celular | urbana-por-subestacao-brasil | 14,7 | 4,9 | 3,0× | 110 → 5 | 6,96 → 0,72 | 7,71 → 1,47 | 154 → 49 | 12,5 → 1,7 | 1,37 → 1,29 | 1,60 → 1,54 | 53,1 → 21,7 | sim |
| celular | grupo-energisa-por-subestacao | 5,2 | 4,1 | 1,3× | 12 → 5 | 1,09 → 0,66 | 1,85 → 1,42 | 56 → 49 | 2,2 → 1,9 | 1,77 → 1,17 | 1,19 → 1,38 | 43,0 → 19,0 | sim |
| celular | inventario-nacional-subestacoes | 4,5 | 4,5 | 1,0× | 4 → 4 | 0,42 → 0,45 | 0,80 → 0,83 | 40 → 40 | 1,7 → 2,0 | 1,13 → 1,15 | 1,66 → 1,68 | 14,6 → 15,1 | sim |
| celular | medidores-por-municipio-brasil | 13,1 | 3,1 | 4,2× | 102 → 5 | 6,65 → 0,32 | 7,41 → 1,07 | 146 → 49 | 11,1 → 1,4 | 1,12 → 1,11 | 1,19 → 0,83 | 34,2 → 16,6 | sim |
| celular | medidores-por-subestacao-brasil | 13,2 | 3,8 | 3,4× | 102 → 5 | 6,65 → 0,30 | 7,41 → 1,06 | 146 → 49 | 11,2 → 1,5 | 1,35 → 1,14 | 1,37 → 1,32 | 33,1 → 17,0 | sim |
| celular | matriz | 2,9 | 3,3 | 0,9× | 2 → 2 | 0,16 → 0,16 | 0,54 → 0,54 | 38 → 38 | 1,4 → 2,2 | 0,77 → 0,89 | 1,06 → 1,48 | 10,5 → 10,5 | sim |

Notas:
* Os cenários sem projeção (abrir o Explorar, Inventário nacional, Matriz) não mudam além do ruído: uma checagem com 5 aberturas
  intercaladas antes/depois deu Matriz 4,8 s × 4,4–4,8 s no celular. O Inventário nacional ficou ~0,4 s mais lento no celular pela
  coluna de área da NUC-48 (mais uma coluna na tabela).
* "Município no Brasil" caiu de 5,6 s para 0,9 s de CPU de script no celular (lista de municípios materializada).
* Meta de 5 s no celular: atingida com gzip em Medidores (3,1 s e 3,8 s), Conjunto (4,5 s), Top 10 menores (4,5 s), Urbana por
  Subestação (4,9 s) e Grupo (4,1 s); Subestação 5,1 s; Alimentador 6,6 s (a projeção de CTMT é a maior: 2,1 MB sem compressão).
  Sem compressão, o piso é a própria abertura da página (5,6 s no celular para 4,3 MB de JS e JSON).
* Medição com mediana de 3 aberturas: suficiente para comparar antes/depois, não para p95.
* A medição "antes" é a repetida em 03/12 com o mesmo script ampliado; a de 02/12 (`DESEMPENHO_ANTES.md`) deu os mesmos valores
  nos cenários em comum (ex.: Subestação 34,3 s desktop / 38,0 s celular).


## 4. Medidores (NUC-38, publicado neste Preview)

Território do medidor pelo `EQME.UC_UG` e, só quando ele não casa, pelo ponto de acoplamento `EQME.PAC` classificado:
PAC_UNICO e PAC_CONCORDANTE atribuem território; PAC_AMBIGUO mantém AMBIGUO no atributo divergente; SEM_VINCULO segue sem vínculo.
99/99 DISTs, 105.036.802 medidores reconciliados (soma das vias = total de EQME em cada DIST).
