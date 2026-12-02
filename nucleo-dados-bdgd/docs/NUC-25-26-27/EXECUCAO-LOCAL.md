# NUC-25 / NUC-26 / NUC-27 — execução local das pendências (base D:)

Executado em 01/12/2026, na máquina com a base `D:\NUCLEO_BDGD_2025`, pelo Claude Code. Somente leitura das bases originais (`staging_parquet`, `proc`, `output-publicavel`). Evidências em [evidencias-locais/](evidencias-locais/).

## Resultado por pendência (`PENDENCIAS-BASE-LOCAL.md`)

| # | Pendência | Resultado | Evidência |
|---|---|---|---|
| 1 | Cubo territorial exato (ativo × SUB × CTMT × CONJ × MUN × ARE_LOC × características essenciais) | **99 DIST, 11 conceitos, 1.502 conferências cubo × fonte, 0 divergências** | `cubo_territorial_x_fonte.csv`, `log_cubo_territorial.txt` |
| 2 | Cubo territorial × inventário, cubo municipal e cubo principal publicados | **0 divergências em códigos reais.** As 175 linhas de diferença são baldes técnicos com regra de agrupamento conhecida (ver abaixo) | `reconciliacao_filtros_universais.csv` (coluna `classe`) |
| 3 | SUB do registro × SUB cadastrado do alimentador (CTMT.SUB) | Entre **2,7% e 6,75%** dos registros divergem (EQTRMT 6,75%, EQSE 5,65%, SSDMT 4,60%). O cruzamento usa o SUB de cada registro; o cadastro não é usado para inferir subestação | `vinculo_sub_ctmt.csv` |
| 4 | Subtotal nacional por SQL próprio no Parquet × portal | **14 ativos, 99 DIST, 0 divergências** por DIST e no subtotal | `reconciliacao_brasil.csv` |
| 5 | Insumos locais das 15 DIST históricas sem BDGD 2025 | Nenhuma tem staging bruto, Parquet ou processamento 2025 na base local. O total segue **subtotal nacional**, não "Brasil completo" | `universo_2025.csv` |
| 6 | Consumo do cubo territorial no portal | Implementado: Matriz (NUC-25) e Explorar (NUC-26) | commits na pilha #27 → #28 → #29 |
| — | Consulta de referência independente para recortes compostos (NUC-25 e NUC-26, critério 2) | **288 recortes sorteados** (4 ativos × 9 DIST, de 1 a 6 dimensões combinadas), todos não nulos: **0 divergências** entre o arquivo publicado e SQL escrito à parte, sem `77_conceitos.fontes()` | `reconciliacao_recortes_parquet.csv` |

### Baldes técnicos (pendência 2)

- **AMBIGUO × SEM_VINCULO (54 linhas):** o inventário junta os códigos de instalação ambíguos no balde "sem vínculo". A soma dos dois baldes é igual nas duas vias.
- **NA (121 linhas):** o cubo territorial mantém como `NA` as entidades que não têm o campo, por exemplo UGAT sem CTMT e EQTRM sem MUN. O inventário e o cubo municipal omitem essas entidades.
  - É esse `NA` que permite ao portal mostrar "a BDGD não identifica…" em vez de zero.

## Correções feitas antes de rodar (scripts deixados pela nuvem)

- `gera_cubo_territorial.py`: aplicar as regras de potência da publicação.
  - kVA vale −1 ("não se aplica") fora de EQTRMT/EQTRAT/EQRE.
  - Fica nulo quando a potência está bloqueada no fato-base da DIST.
- `reconcilia_brasil.py`:
  - a busca de insumos das 15 DIST era recursiva no raiz inteiro (worktrees, `node_modules`) e foi restrita às pastas de insumo;
  - o subtotal passou a usar tolerância relativa, em vez de igualdade exata entre Decimal e float.
- `reconcilia_filtros_universais.py`: classifica os baldes técnicos documentados e só falha em divergência real.
- `90_territorial_web.py` (novo, publicação): a potência reproduz a regra do cubo nacional.
  - O nacional soma kVA com `SUM`, que ignora linhas sem potência dentro de cada grupo.
  - Nas DISTs com potência nacional válida, o nulo de um grupo territorial mais fino vira 0. Onde o nacional é N/D, continua N/D.
  - Verificado pelo teste `tests/territorial-dados.test.ts`: 11 conceitos × 99 DIST, soma igual à do cubo principal em todas as medidas.

## Publicação no portal

- `web/public/data/2025-12-31/territorial/`:
  - 11 conceitos × 99 DIST, 148 MB no total; a maior DIST tem 6,8 MB;
  - os arquivos são carregados **só** para as distribuidoras do recorte;
  - `indice.json` (268 KB) lista 5.574 códigos de município, incluindo códigos fora do IBGE gravados na BDGD (ex.: "0", "TABOCAO"), com rótulo explícito;
  - `relacoes/<dist>.json` guarda as combinações (SUB, CTMT, CONJ, MUN) observadas. Servem só para mostrar opções coerentes entre filtros, nunca para calcular valores.
- **Regra de fonte** (`planoUniversal`):
  - localização ou município sozinhos continuam nos cubos nacionais;
  - o cubo territorial entra com subestação, alimentador ou conjunto (inclusive cruzados), com município + localização, ou com característica ausente dos cubos nacionais.
- **Guarda de vínculo**, igual nos dois caminhos:
  - população inteira sem o campo → N/D com motivo;
  - parte sem código → alerta com a fração excluída.

## Reprodução

```powershell
$env:BDGD_ROOT = "D:/NUCLEO_BDGD_2025"; $env:BDGD_KNOWLEDGE = "C:/GEOIA/GEOIA_DATA_HUB/knowledge"
$py = "D:\NUCLEO_BDGD_2025\.venv\Scripts\python.exe"; $s = "nucleo-dados-bdgd\docs\NUC-25-26-27\scripts-locais"
& $py $s\gera_cubo_territorial.py --saida D:/NUCLEO_BDGD_2025/saida_nuc25          # ~45 min, 99 DIST
& $py nucleo-dados-bdgd\etl\bdgd2025\90_territorial_web.py D:/NUCLEO_BDGD_2025/saida_nuc25/territorial nucleo-dados-bdgd\web\public\data\2025-12-31
& $py $s\reconcilia_filtros_universais.py --saida D:/NUCLEO_BDGD_2025/saida_nuc25
& $py $s\reconcilia_recortes_parquet.py --saida D:/NUCLEO_BDGD_2025/saida_nuc25 --dists 26,31,6600,4950,5370,390,47,2866,39 --por-dist 8
& $py $s\verifica_vinculo_sub_ctmt.py --saida D:/NUCLEO_BDGD_2025/saida_nuc25
& $py $s\reconcilia_brasil.py --saida D:/NUCLEO_BDGD_2025/saida_nuc25
```

## Limitações que permanecem

- **Características fora do cubo territorial.** Com recorte de infraestrutura, só as características essenciais de cada ativo combinam com o recorte, por exemplo transformadores por tipo, A1, fases e potência nominal. As demais ficam **indisponíveis com motivo**, como classe de tensão, situação contábil e tipo de instalação.
- **Visão por entidade (A1/A2 das facetas DDA).** Localização e município funcionam. Subestação, alimentador e conjunto continuam declarados sem fonte: as facetas são por entidade e atributo DDA, não por conceito.
- **Infraestrutura como ativo.** Subestações, alimentadores, circuitos AT, conjuntos, barramentos e bays continuam pelo inventário, sem cubo territorial próprio.
- **Competência.** O recorte universal vale para a data-base 2025-12-31. A série 2022–2024 não tem SUB/CTMT/CONJ publicados.
