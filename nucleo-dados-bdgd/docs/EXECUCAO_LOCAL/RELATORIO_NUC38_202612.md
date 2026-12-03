# NUC-38 — Brasil, Grupo e Distribuidora sem limite de distribuidoras (02/12/2026)

Branch `integracao/homologacao-nuc36-20261202` · PR #36 (rascunho) · commits `a1e1ee8` e `84373aa` · sem merge e sem produção.

## 1. O que foi entregue

| Pedido | Entrega | Evidência |
|---|---|---|
| Filtros universais em Brasil/Grupo/DIST | Índice nacional `territorial/busca/<nivel>.json` (7.792 SUB, 27.883 CTMT, 3.147 CONJ; identidade DIST + código); sem limite de 12 | E2E `nuc38-brasil.spec.ts` |
| Ordem livre dos filtros | Um único estado por dimensão (`u_mun`, `u_area`, `u_sub`, `u_ctmt`, `u_conj`); Município/Localização das Características gravam o mesmo estado da barra; links antigos `f=municipio:` migram | E2E "ordem 1" (Município → SUB → CTMT → CONJ) e "ordem 2" (SUB → CTMT → CONJ → Município) |
| Analisar por Município/SUB/CTMT/CONJ | Em qualquer escopo; acima de 12 DISTs o cubo territorial é baixado em lotes e reduzido às dimensões em uso | `tests/territorial-reduzido.test.ts` (equivalência exata) |
| Top 10 | Maiores, menores e todos (páginas de 100), sobre o escopo inteiro, sem N/D e sem baldes técnicos | E2E: Top 10 = soma independente dos 99 cubos (6.510 subestações válidas; DIST 7371 N/D pela lacuna oficial de TUC 575) |
| Por equipamento sem empresa obrigatória | `inventario/nacional/<tipo>.json` (sub 7.933, ctmt 28.027, ctat 7.491, conj 3.197 linhas); coluna Distribuidora, busca, paginação, CSV, totais do escopo | E2E Brasil, Grupo Energisa e DIST 7019 |
| Conjuntos | Mesmo inventário com totais; colunas não aditivas (subestações, alimentadores) N/D com motivo | E2E |
| Circuitos MT/AT | Entrada única "Circuitos" com Média tensão (CTMT) e Alta tensão (CTAT) | E2E |
| No recorte / Do Brasil | Por ativo: ativo filtrado ÷ mesmo ativo no escopo; sem filtro N/D com motivo. Guarda de validade só nas DISTs que o recorte alcança | E2E com razão conferida no inventário |
| 71 distribuidoras | Nota na tela calculada dos dados | `saida_nuc38/auditoria_subestacoes_99dists.csv` |
| Medidores | `EQME.UC_UG → UC/UG → SUB, CTMT, CONJ, MUN, ARE_LOC` | 99/99, 105.036.802 reconciliados |

## 2. Cobertura das 71 distribuidoras com SUB

As 99 distribuidoras com BDGD 2025 publicada: **71** têm a tabela SUB preenchida (valor no portal = registros no Parquet, 71/71);
**28** publicaram a tabela SUB **vazia** (0 registros no GDB) — entidade inexistente, não falha de processamento nem zero físico.
Em **10** dessas 28 há UCs que apontam códigos de SUB sem cadastro correspondente (ex.: DIST 5353: 20.860 UCs; 5367: 22.438;
598: 20.035); essas UCs aparecem como "Código sem cadastro correspondente", nunca como subestações reais.

## 3. Medidores (EQME)

* Vínculo oficial: `EQME.UC_UG` = `COD_ID` da UC/UG medida; atributos divergentes entre registros do mesmo código → AMBIGUO; sem
  correspondência → SEM_VINCULO. Contagem inalterada: 105.036.802 medidores, reconciliados DIST a DIST (0 divergências).
* Versão publicada nesta entrega (só UC_UG): por município, 7.799.065 medidores sem vínculo e 3.000 ambíguos. Seis DISTs
  concentram a falta de vínculo: 43 (99,7%), 46 (98,9%), 5370 (96,3%), 383 (21,2%), 371 (9,5%) e 4950 (6,4%).
* Causa diagnosticada: nessas DISTs os códigos `UC_UG` e `COD_ID` foram pseudonimizados (SHA-256) de forma incompatível, enquanto
  o ponto de acoplamento oficial `EQME.PAC` casa com o `PAC` das UCs (99,3% na 43; 99,9% na 46). O gerador já aplica a reserva
  pelo PAC (só quando o UC_UG não casa; mesma regra de ambiguidade): 43 → 4.187.145 medidores recuperados pelo PAC; 46 → 174.259;
  5370 continua sem vínculo nos dois campos (29.349). Publicação desta versão em commit seguinte (processamento retomável).

## 4. N/D nacionais que permanecem (legítimos)

| Ativo | Medida | Motivo |
|---|---|---|
| Consumidores | quantidade | 1 DIST com UCBT vazia na publicação (0 cadastral, não zero físico); o resto aparece como subtotal |
| Transformadores de força | potência | 28 DISTs com código de potência sem correspondência no DDA (TPOTAPRT) |
| Transformadores de medida | quantidade | EQTRM vazia em 2025 (DIST 7371): por isso "Transformadores" (todos os tipos) fica N/D só nessa DIST |

Restrições removidas (eram da interface, não dos dados): limite de 12 DISTs, Por equipamento exigindo empresa, No recorte fixo em N/D,
guarda de validade contaminada por DIST fora do recorte, vínculo de medidores não aplicado.

## 5. Testes

* Unitários (Vitest): `territorial-reduzido` (novo), varreduras de inventário ajustadas; demais inalterados.
* E2E: `nuc38-brasil.spec.ts` 21 casos desktop + 1 `@mobile`, todos aprovados localmente; `controles-fontes` e Matriz atualizados
  para o estado único de município/localização e para medidores com vínculo.
* Comparação visual: `saida_nuc38/prints/antes-producao` × `saida_nuc38/prints/depois-hom` (1440×900 e 390×844).
