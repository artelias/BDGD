# NUC-25 / NUC-26 / NUC-27 - execução na máquina local (Windows). NÃO foi executado na nuvem.
# Somente leitura das bases originais (D:\NUCLEO_BDGD_2025). Saída em $Saida. Pare no primeiro erro.
#
# Uso (PowerShell, na raiz do repositório, com o venv do ETL: etl\bdgd2025\requirements.txt):
#   .\nucleo-dados-bdgd\docs\NUC-25-26-27\scripts-locais\executar_local.ps1                      # DIST de amostra
#   .\nucleo-dados-bdgd\docs\NUC-25-26-27\scripts-locais\executar_local.ps1 -Todas                # 99 DIST
#   .\nucleo-dados-bdgd\docs\NUC-25-26-27\scripts-locais\executar_local.ps1 -SoVerificar          # só confere pré-requisitos
param(
  [string]$Raiz = "D:\NUCLEO_BDGD_2025",
  [string]$Conhecimento = "C:\GEOIA\GEOIA_DATA_HUB\knowledge",
  [string]$Saida = "D:\NUCLEO_BDGD_2025\saida_nuc25",
  [string]$Dists = "26,31,6600,4950,5370",
  [switch]$Todas,
  [switch]$SoVerificar
)
$ErrorActionPreference = "Stop"
$aqui = Split-Path -Parent $MyInvocation.MyCommand.Path
$env:BDGD_ROOT = $Raiz
$env:BDGD_KNOWLEDGE = $Conhecimento
if (-not $env:BDGD_DUCKDB_THREADS) { $env:BDGD_DUCKDB_THREADS = "4" }
if (-not $env:BDGD_DUCKDB_MEM) { $env:BDGD_DUCKDB_MEM = "6GB" }
$listaDists = if ($Todas) { "" } else { $Dists }

# pré-requisitos: bases e versão do repositório
foreach ($p in @("$Raiz\staging_parquet", "$Raiz\proc", $Conhecimento)) { if (-not (Test-Path $p)) { throw "Ausente: $p" } }
python -c "import duckdb; print('duckdb', duckdb.__version__)"
git -C $aqui rev-parse --short HEAD
if ($SoVerificar) { Write-Host "Pré-requisitos OK."; exit 0 }

New-Item -ItemType Directory -Force -Path "$Saida\logs" | Out-Null
function Passo($nome, $script, $args2) {
  Write-Host "== $nome"
  python "$aqui\$script" @args2 2>&1 | Tee-Object -FilePath "$Saida\logs\$nome.log"
  if ($LASTEXITCODE -ne 0) { throw "$nome terminou com código $LASTEXITCODE (ver $Saida\logs\$nome.log)" }
}

$d = @(); if ($listaDists) { $d = @("--dists", $listaDists) }
# 1. evidência do vínculo SUB x CTMT (decide se algum cruzamento por cadastro seria aceitável)
Passo "1-vinculo-sub-ctmt" "verifica_vinculo_sub_ctmt.py" (@("--saida", $Saida) + $d)
# 2. subtotais nacionais por SQL independente + universo 2025 (NUC-27)
Passo "2-reconcilia-brasil" "reconcilia_brasil.py" @("--saida", $Saida)
# 3. cubo territorial exato (NUC-25/26) com reconciliação interna contra as fontes do ETL
Passo "3-cubo-territorial" "gera_cubo_territorial.py" (@("--saida", $Saida) + $d)
# 4. cubo territorial x inventário, cubo municipal e cubo principal publicados
Passo "4-reconcilia-filtros" "reconcilia_filtros_universais.py" (@("--saida", $Saida) + $d)
Write-Host "Concluído. Resultados em $Saida. Envie reconciliacao_*.csv, vinculo_sub_ctmt.csv e universo_2025.csv para a revisão do Codex."
