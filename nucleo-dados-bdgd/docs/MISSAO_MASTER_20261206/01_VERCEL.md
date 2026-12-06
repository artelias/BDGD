# Vercel — inventário do projeto `nucleo-dados-bdgd` (06/12/2026, leitura pela API; nada foi excluído nem alterado)

Equipe `arthurhenriqueelias-6367` (`team_3IqA7EuZ6Mr93rksDBf0f5Yv`), projeto `prj_yO3RCoffttr3LSnLP5quAyU26uej`. O projeto
`geoia-data-hub` existe na mesma equipe e não foi tocado. Proteção: SSO em todos os deployments, menos nos domínios próprios.

## Contagem

| Categoria | Quantidade |
|---|---:|
| Deployments listados (todos READY) | 47 |
| Produção (candidatos a rollback) | 2 |
| Previews | 45 |
| Aliases do projeto | 53 |

Os 47 batem com o `count` da paginação. A divergência anterior (46 informados × 47 somados) não se repete hoje. 5 aliases de branch
apontam para deployments que não aparecem mais na lista (`dpl_8nZSph…`, `dpl_6Fk3D8…`, `dpl_G5koin…`, `dpl_DrLpyd…`, `dpl_H5dPuq…`):
são aliases órfãos e provavelmente explicam diferenças em contagens feitas por alias.

## Preservação obrigatória (não excluir)

| Papel | Deployment | Branch / SHA |
|---|---|---|
| Produção atual (`nucleo-dados-bdgd.vercel.app`) | `dpl_8fLms7Za1Zwten4SSX58FbJxCuhn` | `feat/inteligencia-confiabilidade-dec-fec-20261111` `6e9ed95` |
| Rollback anterior | `dpl_Fh8ouusSUWcJUMLb7dty9mEKwLty` | `feat/metodologia-modelos-por-empresa-20261028` `74190e2` |
| v5 homologada (PR #53) | `dpl_FsGgZw4a3qrUTG5v2bb3S9drQwQq` | `feat/nuc43-decfec-validacao-e-foco-20261203` `888b1da` |
| v4 de contingência (PR #52) | `dpl_DKsW5v3u8tbSMcx3ThX81ciL9U1T` | `demo/release-20261204-v4` `ceaf0a0` |
| Preview original do PR #45 | `dpl_4q4aa9aTExiUK79hiXFS8N7zwf1A` | `demo/release-20261204` `a6c2eba` |
| PR #24 | `dpl_5kpFAdA3EduKFukq1JvfpG2LtALr` | `rc/1.1-20261130` `d5216a2` |
| PR #25 | `dpl_J6m51FAyVke536XnXkuhpcjy9Xp5` | `pub/motor-v2-experimental-20261130` `b7b98dd` |
| PR #26 | `dpl_7esY4ATkfmaZWfWgLW4fzS7BcrSy` | `docs/aceite-motor-v2-20261201` `5e92742` |

A lista completa (id, branch, SHA, data) está em `vercel-deployments-20261206.csv`. Qualquer exclusão depende da sua aprovação da
lista definitiva de IDs.

## O que não foi possível verificar por esta API

- **Tamanho por deployment e armazenamento total** (o levantamento anterior indicava 22,81 GB): a API usada não devolve tamanho. Cada
  build publica ~335 MB de `public/data` (229 MB só de `territorial/`), o que é coerente com a ordem de grandeza observada.
- **Ignored Build Step: ativo, confirmado.** O push da branch desta missão (`integracao/missao-master-20261206`, `a1947ce`) gerou o
  deployment `dpl_6exLght1cDpjSDi71kNxNRhg4ZY9` com estado **CANCELED**: a regra ignorou o build de uma branch que não é a de
  homologação. O GitHub Actions rodou normalmente. Consequência: a candidata não tem Preview próprio enquanto a branch não for incluída
  na regra ou o deploy não for disparado à mão no painel (decisão sua; a regra não foi alterada nesta missão).
- Nesta missão houve um único push de branch nova (a candidata consolidada) e nenhum build foi consumido.
