# Scripts locais — NUC-25 / NUC-26 / NUC-27

**Não executados na nuvem.** Rodar na máquina Windows com a base em `D:\NUCLEO_BDGD_2025` e o venv do ETL (`etl/bdgd2025/requirements.txt`).

```powershell
.\nucleo-dados-bdgd\docs\NUC-25-26-27\scripts-locais\executar_local.ps1 -SoVerificar   # pré-requisitos
.\nucleo-dados-bdgd\docs\NUC-25-26-27\scripts-locais\executar_local.ps1                # 5 DIST de amostra
.\nucleo-dados-bdgd\docs\NUC-25-26-27\scripts-locais\executar_local.ps1 -Todas         # 99 DIST
```

| Script | O que faz | Saída |
|---|---|---|
| `verifica_vinculo_sub_ctmt.py` | % de registros cujo SUB difere do SUB do alimentador cadastrado | `vinculo_sub_ctmt.csv` |
| `reconcilia_brasil.py` | subtotais nacionais por SQL próprio × portal; insumos locais das 15 DIST sem BDGD 2025 | `reconciliacao_brasil.csv`, `universo_2025.csv` |
| `gera_cubo_territorial.py` | cubo exato ativo × SUB × CTMT × CONJ × MUN × ARE_LOC × características (regra de `77_conceitos.fontes()`) | `territorial/<conceito>/<dist>.json`, `territorial/reconciliacao.csv` |
| `reconcilia_filtros_universais.py` | cubo territorial × inventário, cubo municipal e cubo principal publicados | `reconciliacao_filtros_universais.csv` |

Todos saem com código 1 se houver divergência. Nenhum altera o pacote publicado nem as bases originais.
