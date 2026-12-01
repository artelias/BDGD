# NUC-25 · NUC-26 · NUC-27 — filtros universais e valores Brasil

Missão executada no Claude Code Cloud em 01/12/2026, sem acesso ao disco D:, ao PowerShell local ou ao Codex CLI. Só artefatos versionados no GitHub foram usados.

## Branches e dependências

| Issue | Branch | Base | Conteúdo |
|---|---|---|---|
| NUC-25 | `feat/nuc-25-filtros-universais-matriz` | `pub/motor-v2-experimental-20261130` (PR #25; o #26 só adiciona documentação) | camada compartilhada `lib/filtros-universais.ts`, barra de recorte universal, Matriz, auditoria de fontes, scripts locais |
| NUC-26 | `feat/nuc-26-filtros-universais-explorar` | NUC-25 | Explorar (cartões, Analisar por, tabela, CSV), visão por entidade A1/A2, inventário de objetos |
| NUC-27 | `fix/nuc-27-auditoria-valores-brasil` | NUC-26 | contrato de cobertura nacional, correções Brasil em 5 telas, matriz de auditoria |

Ordem de revisão e merge: #25 → NUC-25 → NUC-26 → NUC-27. Nenhum merge ou deploy de produção foi feito.

## Concluído e validado na nuvem

- Recorte universal (localização, município, subestação, alimentador, conjunto) compartilhado por Matriz e Explorar, aplicado antes da agregação, com interseção com os filtros de cada ativo, estado na URL, chips, limpeza individual e total, poda ao trocar de distribuidora, CSV com `recorte_universal` e `fonte_recorte` (contrato padrão do CSV inalterado).
- Fontes exatas e guardas: cubos do conceito para localização/município (guarda de cobertura contra o cubo principal); inventário por DIST para subestação/alimentador/conjunto, só nas colunas que **reconciliam exatamente** com o total oficial (15 + 12 + 15 pares; guarda por DIST). Sem fonte exata: indisponível com motivo, nunca zero, nunca número sem o recorte. Ver [AUDITORIA-FONTES.md](AUDITORIA-FONTES.md).
- A1/A2: localização/município pelas facetas DDA com todas as dimensões; soma de vários códigos só em medida aditiva; A2 suspenso (não apagado) sem cubo de três dimensões.
- Valores Brasil: subtotal rotulado e motivo real em Panorama, Explorar, Evolução, Comparador e Matriz; inconsistência do menu do Explorar corrigida. Ver [AUDITORIA-BRASIL.md](AUDITORIA-BRASIL.md) e [matriz-auditoria-brasil.csv](matriz-auditoria-brasil.csv).
- Reconciliação **interna** entre artefatos publicados: inventário × total oficial (99 DIST), cubos municipal/localização × total oficial, subtotal nacional do portal × `output-publicavel/2025-12-31/ativos_totais.csv` (SHA-256 do manifesto).
- Testes: TypeScript, ESLint, Vitest (de 245 para 343 testes), validações de contrato/pacote/série/homologação da CI, builds de produção, de publicação simulada e de homologação, E2E de produção e de publicação, e Playwright completo (desktop, Android e iPhone estreito) sobre a build de homologação — resultados no PR da NUC-27.

## Implementado, mas dependente da base local

- `scripts-locais/` (não executados): cubo territorial exato, reconciliação dos filtros contra o Parquet, divergência SUB × CTMT.SUB registro a registro, subtotais nacionais por SQL independente e levantamento do universo 2025. Só a sintaxe foi verificada.
- Toda afirmação "reconciliado com a fonte canônica/Parquet" dos critérios de aceite fica **pendente** até esses scripts rodarem. Ver [PENDENCIAS-BASE-LOCAL.md](PENDENCIAS-BASE-LOCAL.md).

## Bloqueado por ausência de dados

- Cruzamentos município ∩ localização, subestação ∩ alimentador ∩ conjunto, qualquer nível de infraestrutura ∩ município/localização e infraestrutura ∩ característica do ativo (ex.: SE + fases do transformador): o pacote publicado não tem essas combinações. O portal mostra indisponível com motivo. Destravar exige o cubo territorial (pendência 1) e o consumo dele no portal (pendência 6, não implementado).
- Total Brasil 2025 completo: 15 de 114 distribuidoras históricas sem BDGD 2025; só 2 com incorporação documentada. Decisão de homologação (pendência 5).

## Revisão

A revisão independente do Codex (PowerShell local) **não foi feita** e continua pendente; nenhum parecer foi presumido.
