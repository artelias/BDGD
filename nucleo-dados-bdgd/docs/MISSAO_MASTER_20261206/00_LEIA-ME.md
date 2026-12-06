# Missão master 06/12/2026 — controle e retomada

| Item | Valor |
|---|---|
| Base | candidata v5, PR #53, `feat/nuc43-decfec-validacao-e-foco-20261203` @ `888b1da` (CI 5/5 verde) |
| Branch da missão | `integracao/missao-master-20261206`, criada de `888b1da`, sem rebase e sem reescrita |
| Ponto de restauração | `888b1da` (v5) e o Preview `dpl_FsGgZw4a3qrUTG5v2bb3S9drQwQq`, ambos intactos |
| Ambiente | nuvem (Linux, 2 CPUs, 7 GB). Sem Windows, sem Codex CLI, sem as bases em D: (ver `04_BLOQUEIOS_E_PENDENCIAS.md`) |
| Produção | `6e9ed95`, intocada. Sem merge e sem deploy de produção |

## Arquivos desta pasta

| Arquivo | Conteúdo |
|---|---|
| `01_VERCEL.md`, `vercel-deployments-20261206.csv` | inventário dos 47 deployments, aliases e lista de preservação |
| `02_FASE_ZERO_ISSUES.md` | classificação de cada issue contra a v5, com evidência e ação no Linear |
| `03_DESEMPENHO.md`, `medicoes/` | medição antes × depois de 20 cenários em desktop e celular, com o método |
| `04_BLOQUEIOS_E_PENDENCIAS.md` | o que depende das bases locais, do Codex ou de decisão humana |

## O que esta branch muda

1. **NUC-66.** DEC, FEC, DEC ÷ limite e FEC ÷ limite de 2025 entram no ranking de Conjuntos. A fonte é o produto validado da
   Confiabilidade (`clusters/conjuntos.json`), com junção exata por (DIST, código): 3.147 de 3.147 conjuntos com apuração e 3.013 com
   12 meses. A apuração parcial fica N/D com motivo. Gerador: `etl/bdgd2025/98_indicadores_infra.py`. Só `conj.json` mudou; os demais
   produtos têm o mesmo sha256.
2. **NUC-47.**
   - Pré-carga no `<head>`, restrita aos dois casos em que a medição mostrou ganho (`src/lib/precarga.ts`).
   - Laços sem alocação por linha na junção do cubo territorial (`mesclarTerritorial`).
   - Acumulador por categoria sem um `Map` para cada subestação, alimentador ou conjunto (`distribuicao`).
   - Os números não mudam: 481 testes Vitest e 151 E2E aprovados.
3. **Medição reprodutível.**
   - `web/scripts/medir-missao.mjs`: 20 telas e escopos, desktop e celular, com Brotli como a CDN e modo A/B intercalado.
   - `web/scripts/comparar-medicoes.mjs`: tabela antes × depois.

## Retomada (outra sessão ou máquina local)

1. `git fetch && git switch integracao/missao-master-20261206`, e depois ler esta pasta.
2. No Windows, com as bases: tratar os itens de `04_BLOQUEIOS_E_PENDENCIAS.md` na ordem da tabela.
3. Medir de novo:
   - `npm run build`;
   - `node scripts/medir-missao.mjs out depois.json "rotulo"`;
   - para A/B, `COMPARAR=<outB>:<saidaB>:<rotuloB>`.
