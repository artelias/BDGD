# NUC-48/49/50 — áreas, município espacial e extensão por bitola (Preview B, 02–03/12/2026)

Branch `perfgeo/nuc46-50`, PR #38 (rascunho; base: Preview A). Todos os produtos são calculados offline, sobre a geometria
original da BDGD 2025 e a malha municipal IBGE 2025 completa, sem simplificação. Quando falta dado, o valor fica N/D com o
motivo; nada é inferido.

## 1. NUC-48 — área de subestações e conjuntos

| Produto | Regra | Cobertura | Validação |
|---|---|---|---|
| `inventario/atributos/sub.json` | Área em **m²** do polígono original da SUB, com a chave `(DIST, COD_ID)` | 7.792 SUB em 71 DISTs: **7.757 com área**. 35 polígonos simbólicos (< 20 m²) ficam N/D com motivo, nunca zero. 2 áreas acima de 1 km² com alerta (DIST 38 SRT, 1,05 km²; DIST 63 YGI, 1,12 km²). Mediana 3.811 m² | `tests/nuc48-50-produtos.test.ts`: área ≥ 20 m² ou N/D com motivo; soma das categorias = objetos; as SUB com área são exatamente as do índice nacional de busca |
| `inventario/atributos/conj.json` | Área em **km²** do polígono do conjunto (módulo de confiabilidade) | 3.631 conjuntos: **3.147 com área**; os demais não têm polígono | Área > 0 ou N/D com motivo |

As colunas `area_m2` (SUB) e `area_km2` (CONJ) entram no inventário por DIST e no inventário nacional (`91_infra_nacional_web.py`).

## 2. NUC-49 — município calculado espacialmente

`etl/bdgd2025/96_municipio_espacial.py` usa a malha IBGE 2025 (`BR_Municipios_2025.shp`): 5.573 municípios, SIRGAS 2000
(EPSG:4674), nenhuma geometria precisou de correção. O processamento é feito uma DIST por vez, com checkpoint.

| Objeto | Regra | Resultado |
|---|---|---|
| SUB, município da instalação | Município com a maior área do polígono da subestação | 7.792 de 7.792 com município; 44 polígonos cruzam divisa (a fração aparece na tela) |
| SUB, município **atendido** | Município com mais km de rede MT dos alimentadores cuja `CTMT.SUB` é a subestação. É uma métrica separada, em coluna própria | 4.029 SE em 99 DISTs; 3.156 atendem mais de um município. As 84 SE referenciadas cujos alimentadores não têm nenhum trecho MT ficam N/D |
| CTMT (alimentador) | `COMP` de cada trecho rateado entre municípios pela fração do comprimento geodésico; predominante = maior km | 27.629 alimentadores: **3.146.152 km** (= Redes MT); 98,4 km sem município (sem geometria, fora da malha ou na divisa); 10.430 cruzam divisa; **0 empates** |
| CTAT (circuito AT) | Mesma regra do CTMT | 8.462 circuitos: **146.559 km** (= Redes AT); 6,3 km sem município; 3.281 cruzam divisa; 0 empates |
| CONJ | Município com a maior área de interseção | 3.147 conjuntos; 2.736 abrangem mais de um município |

**Reconciliação.** Em cada DIST, o km rateado (municípios + baldes sem município) é igual a `SUM(COMP)`: QA `ok` em 99/99 DISTs
para CTMT e CTAT. No arquivo publicado, o km por município somado por DIST é igual ao km de Redes MT/AT do cubo principal.

**Testes.**
- `tests/nuc49-municipio-espacial.test.ts`:
  - km por DIST igual a Redes MT/AT;
  - um registro por circuito;
  - código IBGE conhecido e fração em (0, 1];
  - sem empates;
  - uma linha por SUB do índice nacional;
  - km MT da SE atendida igual à soma dos alimentadores;
  - colunas do inventário nacional iguais aos produtos por objeto.
- `e2e/nuc49-municipio.spec.ts`:
  - colunas "instalação" e "atendido" separadas na SE;
  - valores na tela iguais aos dos produtos;
  - "%" quando o alimentador cruza divisa;
  - inventário nacional com as duas colunas.

**Execução.** De 00:59 a 05:28 em 03/12, cerca de 4,5 h, uma DIST por vez. Pico de memória do processo: 879 MB; mínimo de memória
livre: 445 MB. As DISTs mais lentas foram 4950 (31 min), 6072 (22 min), 390 (22 min) e 405 (19 min).

**Correção nesta rodada.** O `km_sem_municipio` da SE atendida era calculado como `total − Σ parcelas`. Como cada parcela é
arredondada a 6 casas, o resultado podia sair −0,000001 km. Agora é a soma direta dos baldes dos alimentadores (sem geometria,
fora da malha e divisa).

## 3. NUC-50 — extensão da rede por bitola

`SSD*.TIP_CND → SEGCON.BIT_FAS_1` (domínio TCABOBIT). A medida é a extensão da **rede física**, contando cada trecho uma vez, sem
multiplicar pelas fases.

| Nível | km de rede | Fases com bitolas diferentes | Neutro com seção diferente | Fase 1 sem bitola informada |
|---|---:|---:|---:|---:|
| BT | 1.750.884 | 1.011,5 km | 140.911 km | 469.449 km |
| MT | 3.146.152 | 105,1 km | 163.533 km | 5.271 km |
| AT | 146.559 | 6,1 km | — | — |

- O código `0` em `BIT_FAS_2/3` significa fase ausente, não bitola diferente: só se comparam fases presentes.
- Bitola não informada aparece como categoria "Não informado", nunca redistribuída.
- 251 combinações DIST × nível conferem com `SUM(COMP)` e com o cubo principal de Redes. A publicação é abortada se divergir.
- Testes: `tests/nuc48-50-produtos.test.ts`, que verifica, por DIST e nível, que o cubo de bitola é igual ao principal, e
  `e2e/nuc50-bitola.spec.ts`, que verifica que a maior bitola na tela é igual à soma do cubo e que o total de Redes não muda.

## 4. Itens N/D que continuam N/D

| Item | Situação |
|---|---|
| Área de SUB/CONJ | 35 SUB com polígono simbólico; 484 conjuntos sem polígono. Ficam N/D com motivo |
| km do alimentador | 98,4 km MT e 6,3 km AT sem município (sem geometria, fora da malha ou na divisa). Fazem parte do total e não são atribuídos a nenhum município |
| Município da SE atendida | 84 SE com alimentadores sem nenhum trecho MT |
| Bitola | 469.449 km BT e 5.271 km MT com a fase 1 sem bitola informada, mostrados como "Não informado" |
