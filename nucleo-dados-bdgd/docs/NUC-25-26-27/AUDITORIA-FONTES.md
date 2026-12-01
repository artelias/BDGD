# NUC-25 / NUC-26 — auditoria das fontes dos filtros universais

Data: 01/12/2026 · Base: ponta do PR #25 (`pub/motor-v2-experimental-20261130`, `b7b98dd`); o PR #26 só adiciona documentação.
Executado na nuvem, **só com artefatos versionados no GitHub**. Nenhum Parquet ou GDB foi lido. Toda reconciliação abaixo é **interna** entre artefatos publicados; a reconciliação contra a base canônica está em [PENDENCIAS-BASE-LOCAL.md](PENDENCIAS-BASE-LOCAL.md).

## 1. O que o pacote publicado tem (web/public/data/2025-12-31)

| Filtro universal | Onde existe | Combina com | Não combina com |
|---|---|---|---|
| Localização (ARE_LOC: UB/NU) | cubo `principal` (e `potencia`, `condutor`) de 8 conceitos | características do mesmo cubo | município, SUB/CTMT/CONJ |
| Município (MUN) | cubo `municipio` de 8 conceitos (só com `tipo`, ou `nivel` + `situacao`) | tipo / nível / situação | localização, demais características, SUB/CTMT/CONJ |
| Subestação, alimentador, conjunto | `inventario/<dist>.json`: **total** de 15 medidas por elemento | — (só o total do ativo) | qualquer característica, território, outro nível |
| Circuito AT | inventário | — | não usado: regras diferentes das do ativo (ver §2) |

Conceitos sem `area`: geradores, reguladores, medidores, subestações, alimentadores, circuitos AT, conjuntos, barramentos. Sem `municipio`: redes, ramais, medidores e os de infraestrutura.

## 2. Inventário por nível × total oficial da Matriz

Para cada coluna do inventário, a soma de **todos** os elementos (inclusive os baldes `SEM_CODIGO`, `NA`, `SEM_VINCULO`) foi comparada, DIST a DIST, com o total oficial do ativo (`ativosTotais`). Detalhe: [reconciliacao-inventario-x-matriz.csv](reconciliacao-inventario-x-matriz.csv). Teste automatizado: `web/tests/filtros-universais-dados.test.ts`.

- **Fecham exatamente em todas as DISTs com valor**: 15 pares por subestação, 12 por alimentador (exceto geradores) e 15 por conjunto — consumidores, geradores, iluminação, rede MT/BT/AT, ramais, transformadores de distribuição (quantidade e kVA), de força, chaves, religadores, disjuntores, reguladores, bancos de capacitores, alimentadores e barramentos (por SE).
- **Geradores por alimentador**: divergem em 31 DIST (UGAT sem o campo CTMT). Usado com **guarda por DIST**: onde a soma não fecha, a DIST fica N/D com o motivo.
- **Recusados** (regra diferente da do ativo): alimentadores e subestações por conjunto (contagem distinta a partir das UCs; divergem em 65 e 53 DIST) e todo o nível de circuito AT (consumidores/geradores só AT).

Implicação: um valor por subestação/alimentador/conjunto só é exibido quando a soma do inventário fecha com o total oficial **naquela DIST**; isso garante que cada registro foi atribuído a exatamente um elemento.

## 3. Por que não há cruzamento subestação × alimentador

O cadastro do alimentador (`CTMT.SUB`) **não** reproduz a atribuição dos ativos (`SUB` do próprio registro). Somando os alimentadores de cada SE pelo cadastro e comparando com o total da SE pelo campo do ativo (7.792 SEs, 99 DIST):

| Coluna | SEs divergentes | DISTs 100% coerentes |
|---|---:|---:|
| chaves | 4.346 (55,8%) | 47 |
| consumidores | 3.337 (42,8%) | 57 |
| rede MT | 1.155 (14,8%) | 71 |
| transformadores de distribuição | 1.084 (13,9%) | 74 |

Portanto `CTMT.SUB` é usado **só para navegação** (agrupar alimentadores no seletor) e para listar alimentadores de uma SE no inventário de objetos (onde o próprio objeto é o CTMT). Valores de "SE ∩ alimentador", "nível ∩ nível", "nível ∩ município/localização" e "nível ∩ característica" ficam **indisponíveis com motivo**. Medida registro a registro: `scripts-locais/verifica_vinculo_sub_ctmt.py`.

## 4. Município e localização × total oficial

Detalhe: [reconciliacao-municipio-localizacao.csv](reconciliacao-municipio-localizacao.csv). Selecionando todos os municípios (ou UB+NU+demais códigos), o cubo reproduz o total oficial para consumidores, geradores, iluminação, transformadores de distribuição (quantidade e kVA), chaves, religadores, reguladores, bancos de capacitores e postes. Exceções tratadas pela **guarda de cobertura** (o cubo com a dimensão precisa reproduzir o cubo principal na população efetiva do recorte):

- **Transformadores de medida** (EQTRM não tem MUN; o cubo municipal só tem EQTRAT/EQTRMT): N/D em 98 DIST, com o motivo "a fonte com município não cobre toda a população… (sem EQTRM)". Nunca zero.
- **Seccionalizadores** (recorte-base usa `a1`, ausente do cubo municipal): indisponível.
- Divergências restantes em força, disjuntores, reatores e torres ocorrem só onde o total oficial é **zero** e a DIST não tem linhas no cubo: equivalentes.

## 5. Visão por entidade (A1/A2) — facetas DDA (NUC-26)

As facetas têm `ARE_LOC` e `MUN` em 1 dimensão e poucos pares `ARE_LOC × atributo` (ex.: UCBT com CLAS_SUB, FAS_CON, GRU_TAR). Não há facetas de 3 dimensões nem SUB/CTMT/CONJ. Regras aplicadas:

- A1 com recorte universal só quando existe a faceta {A1, ARE_LOC/MUN}; senão "sem cubo para este atributo".
- Vários municípios/localizações só somam em medidas aditivas (`rollup` e partição disjunta). `quantidade` de UC é contagem distinta (não aditiva): recusada com motivo; `quantidade_registros` soma.
- A2 fica **suspenso** (a escolha permanece na URL) quando falta cubo de três dimensões; volta ao limpar o recorte universal.
- Subestação/alimentador/conjunto: análise A1/A2 sem fonte, declarado; os fatos do topo ficam N/D com o motivo.
