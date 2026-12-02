# 04 — Roteiro de merge, deploy, teste pós-publicação e rollback

> **Nada aqui foi executado.** Cada passo exige a autorização indicada. Até lá, o Motor V2 continua bloqueado na produção (`/data/motor-v2/indice.json` → 404, verificado em 01/12/2026).

## 0. Estado de partida (verificado em 01/12/2026)

| Item | Valor |
|---|---|
| Branch da produção | `feat/inteligencia-confiabilidade-dec-fec-20261111` @ `6e9ed956cf059a849041dd97cc44157213b789c3` (**não é a `main`**) |
| Produção | `dpl_8fLms7Za1Zwten4SSX58FbJxCuhn`, criado por **redeploy manual** do preview dessa branch (`source: redeploy`) |
| Push nessa branch | gera **só preview** (`target: null` em todos os deploys anteriores). A produção nunca é atualizada sozinha |
| PR #24 | `rc/1.1-20261130` (`d5216a2`) → `feat/inteligencia-confiabilidade-dec-fec-20261111` (`6e9ed95`), rascunho, mesclável |
| PR #25 | `pub/motor-v2-experimental-20261130` (`b7b98dd`) → `rc/1.1-20261130` (`d5216a2`), rascunho, mesclável |
| Linearidade | `6e9ed95` → `d5216a2` → `b7b98dd`, sem divergência; os dois merges podem ser **avanço rápido** (os SHAs validados são preservados) |
| Variáveis na Vercel | nenhuma |
| Tag congelada | `rc-1.1-20261130-final` → `d5216a2` (não mover) |

## 1. Merge do PR #24 (RC 1.1) — exige o termo 04 aceito

**Ordem:** #24 primeiro e depois #25. Assim cada termo corresponde a um merge: o termo 04 libera a RC 1.1 e o termo 08 libera o Motor V2. Se o termo 08 não for autorizado, a produção pode receber só a RC 1.1, com o Motor V2 fechado.

**Método recomendado: avanço rápido por push.** É feito por Arthur, num clone com permissão de escrita. Preserva o SHA exato `d5216a2`, que tem CI e evidências; o GitHub marca o PR como mesclado automaticamente.

```powershell
git fetch origin
git rev-parse origin/feat/inteligencia-confiabilidade-dec-fec-20261111   # deve ser 6e9ed956cf05...
git merge-base --is-ancestor 6e9ed956cf059a849041dd97cc44157213b789c3 d5216a27f7d3102438e7fbe3c4bb460e2929c211; $?   # True
git push origin d5216a27f7d3102438e7fbe3c4bb460e2929c211:refs/heads/feat/inteligencia-confiabilidade-dec-fec-20261111
```

- **Não use `--force`.** Se o push for recusado, alguém mexeu na branch: pare e investigue.
- **Alternativa pela interface do GitHub:** marcar #24 como "Ready for review" e depois "Create a merge commit". Isso cria um SHA novo com a mesma árvore. Não use "Squash" nem "Rebase", que reescrevem os commits.

Resultado: um **preview** da branch com `d5216a2` (portão em homologação). A produção não muda.

## 2. Merge do PR #25 (candidata do Motor V2) — exige o termo 08 autorizado e H1–H6 aprovados

1. No PR #25, trocar a base para `feat/inteligencia-confiabilidade-dec-fec-20261111` (Edit → base). Depois do passo 1, o diff continua idêntico: 9 commits, 22 arquivos.
2. Avançar a branch:

```powershell
git fetch origin
git rev-parse origin/pub/motor-v2-experimental-20261130   # deve ser b7b98dd2ef830f7d305ae9aa5ea974cbb9557d99
git push origin b7b98dd2ef830f7d305ae9aa5ea974cbb9557d99:refs/heads/feat/inteligencia-confiabilidade-dec-fec-20261111
```

3. O GitHub marca o #25 como mesclado. O ponteiro `rc/1.1-20261130` fica em `d5216a2`, como registro histórico.
4. Opcional (humano): criar a tag `pub-motor-v2-20261201` em `b7b98dd`. Não mover a tag `rc-1.1-20261130-final`.

**Se usar "Create a merge commit" na interface:** anote o SHA `M` gerado e confira `git rev-parse M^{tree}` = `9e470ec849441f9e887f2e6b71c0ff713e9fa5b7`. Árvore diferente: pare.

## 3. Deploy de produção — exige o termo 08 assinado e a autorização específica do responsável pela publicação

1. Vercel → projeto `nucleo-dados-bdgd` → Settings → Environment Variables → **Add**:
   - nome `MOTOR_V2_PUBLICACAO`, valor `experimental-termo-08`;
   - ambiente **somente Production**; desmarque Preview e Development.
2. Vercel → Deployments: localize o **preview** da branch `feat/inteligencia-confiabilidade-dec-fec-20261111` com o commit `b7b98dd` (ou `M`). No menu ⋯, use **Redeploy** e escolha **Production**, o mesmo caminho usado para `6e9ed95`. **Não marque "Use existing Build Cache".** A build precisa rodar de novo para ler a variável de produção.
3. No log da build, confirme as duas linhas:
   - `MOTOR V2: portão aberto (publicacao); perfil público publicacao-experimental-termo-08/1 gerado em public/data/motor-v2 (115 arquivos, índice sha256 c986085461b7d4b86ed00d7e9370262bf0bbe752c41af5f7f969ba0480353008)`;
   - `next build` sem erro, com Next.js 16.4.6.
   - Se aparecer "portão fechado" ou "homologacao", **não promova**: a variável não foi lida.

**Publicar só a RC 1.1, sem o Motor V2** (termo 04 aceito, termo 08 não): faça o passo 3 sobre o preview de `d5216a2`, **sem** criar a variável. O portão fica fechado.

## 4. Teste pós-publicação (até 30 minutos depois)

Na pasta `HOMOLOGACAO/ACEITE_MOTOR_V2_20261201`:

```powershell
python -X utf8 verificar_motor_v2_servido.py https://nucleo-dados-bdgd.vercel.app publicacao --saida pos_publicacao.json
```

Esperado `"resultado": "OK"`, ou seja:
- perfil `publicacao-experimental-termo-08/1`;
- 25 métricas, sem consumidores e sem kVA;
- os 115 arquivos com o SHA-256 do manifesto;
- o rótulo "Laboratório experimental · não homologado", sem "Homologação".

Integridade do restante do portal:
```powershell
python -X utf8 D:\Claude\BDGD_FINAL\verificar_producao.py <SHA publicado> https://nucleo-dados-bdgd.vercel.app pos_publicacao_portal.json
```
Esperado: todos os arquivos de `public/` idênticos ao commit, sem divergências.

Opcional, E2E contra o domínio público, no diretório `web` de um checkout do SHA publicado:
```powershell
$env:PW_BASE_URL = "https://nucleo-dados-bdgd.vercel.app"; $env:PW_PUBLICACAO = "1"; npx playwright test e2e/motor-v2-publico.spec.ts e2e/publicacao-autorizada.spec.ts --project=desktop
```

Checagem visual rápida no celular:
- o menu mostra "Laboratório Motor V2 · Experimental";
- o aviso aparece no topo;
- a página Previsões continua com o motor publicado.

**Qualquer falha nesta seção leva ao rollback da seção 5.**

## 5. Rollback (critérios: termo 08, seção 9, ou falha na seção 4)

**Imediato (segundos):**
1. Vercel → Deployments → produção anterior → ⋯ → **Instant Rollback**. Hoje é `dpl_8fLms7Za1Zwten4SSX58FbJxCuhn` (`6e9ed95`); se a RC 1.1 já tiver sido publicada antes, é o deploy dela.
2. Confirme o fechamento:
```powershell
python -X utf8 verificar_motor_v2_servido.py https://nucleo-dados-bdgd.vercel.app fechado
```

**Definitivo:**
1. Remova `MOTOR_V2_PUBLICACAO` do ambiente Production.
2. Faça **Redeploy** para Production do mesmo SHA, sem cache. O resultado é a RC 1.1 com o Next.js 16.4.6 e o portão fechado.
3. Verifique de novo com `fechado`. Depois de um Instant Rollback, a Vercel deixa de apontar o domínio automaticamente para novos deploys de produção. Quando o deploy definitivo estiver pronto, aponte o domínio para ele com **Promote** (ou **Undo Rollback**).

Não é preciso reverter commits no Git: o portão é controlado só pela variável.

## 6. Depois da publicação

- Mesclar o PR documental (LEIAME e esta pasta de aceite) na branch da produção. O push gera só preview; não há necessidade de novo deploy de produção.
- Arquivar as evidências: `pos_publicacao.json` e `pos_publicacao_portal.json`.
