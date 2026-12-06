# Desempenho — diagnóstico das telas e antes × depois (06/12/2026)

## Método

- Script: `web/scripts/medir-missao.mjs` (Playwright + CDP, sem dependência nova). A tabela sai de `web/scripts/comparar-medicoes.mjs`.
- Builds de homologação: antes = v5 `888b1da`, depois = esta branch.
- Servidor estático com Brotli (como a CDN da Vercel) e os mesmos cabeçalhos de cache do `vercel.json`.
- Rede 4G simulada: 9 / 1,5 Mbps, 60 ms. Cache HTTP desligado, abertura a frio.
- Perfis:
  - desktop: 1440×900, CPU 1×;
  - celular: 390×844, CPU 4× mais lenta.
- Métricas:
  - "Tempo": do pedido da página até o seletor do resultado (valor, Top 10, tabela) visível;
  - LCP e longas tarefas: medidos com `PerformanceObserver`;
  - "Bloqueio da thread": Σ(longa tarefa − 50 ms) até o resultado, um indicador de responsividade (o INP exige interação real);
  - MB: transferidos, já comprimidos.
- **A/B intercalado:** cada repetição abre o build antigo e, logo em seguida, o novo, para os dois enfrentarem a mesma condição da
  máquina. Mediana de 3 aberturas por cenário, em 20 cenários e nos dois perfis.
- **Ruído medido:** 5 cenários foram repetidos com 7 aberturas intercaladas no celular. O intervalo entre a abertura mais rápida e a
  mais lenta do mesmo build chega a ±20%. Diferença de mediana abaixo de ~10% no celular não é ganho nem perda. Os valores
  individuais estão em `medicoes/`.
- **Limite do ambiente:** máquina de nuvem com 2 CPUs e servidor local. Os números servem para comparar builds, não para prever o
  tempo absoluto na Vercel.

## Linha de base (v5 `888b1da`) — onde o tempo vai

| Constatação | Evidência |
|---|---|
| A maioria das telas já fica dentro da meta no desktop | 14 de 20 cenários ≤ 1,5 s. Panorama, Matriz, Comparador, Evolução, Confiabilidade, Previsões e Catálogo de publicações ficam em ~0,95 s |
| O piso no desktop é o JavaScript | ~0,6 MB comprimidos (1,3 MB descomprimidos) em 60–75 requisições. Ninguém chega ao resultado antes de ~0,9 s em 4G |
| No celular o custo dominante é a CPU | Mesmo HTML/JS: 1,9–2,3 s nas telas simples, com 300–900 ms de bloqueio da thread |
| Explorar com agrupamento territorial (SE, alimentador, conjunto) é o mais lento | Cadeia sequencial: índice do pacote (87 KB) → conceito (250 KB / 0,9 MB) → índice das projeções → projeção (487 KB / 1,7 MB). Depois vêm ~1,2 s de CPU no celular (junção, agregação, ordenação e desenho) |
| Grupos comparáveis | `clusters/conjuntos.json` (815 KB comprimido / 2,3 MB) só era pedido depois da página montar |
| Troca de filtro com cache | Explorar Brasil → Grupo: 0,05 s no desktop e 0,18–0,35 s no celular (meta de 0,5 s cumprida) |

## Resultado: antes × depois (A/B intercalado)

### Desktop

| Tela | Antes (s) | Depois (s) | Leitura |
|---|---:|---:|---|
| Grupos comparáveis (Confiabilidade) | 2,48 | 2,04 | **ganho de 17%**; repetiu-se nas três rodadas |
| Explorar · por SE no Brasil | 2,10 | 1,99 | 6% (dentro do ruído) |
| Explorar · por alimentador no Brasil | 2,45 | 2,45 | igual |
| Demais 17 cenários | 0,92–1,97 | 0,93–1,95 | iguais (±5%) |

### Celular

| Tela | Antes (s) | Depois (s) | Leitura |
|---|---:|---:|---|
| Grupos comparáveis (Confiabilidade) | 4,31 | 3,81 | **ganho de 12%**; em rodada separada, 3,86 → 3,12 |
| Explorar · por alimentador no Brasil | 4,18 | 4,12 | igual (7 aberturas) |
| Evolução, Previsões, Catálogo, Matriz com SE | — | — | variaram de −22% a +27% na rodada de 3 aberturas e ficaram iguais (±7%) na de 7: era ruído |
| Demais cenários | 1,82–3,75 | 1,82–3,63 | iguais |

Tabela completa (20 cenários × 2 perfis, com LCP, bloqueio, MB e requisições): `medicoes/final-antes.json` e
`medicoes/final-depois.json`, geradas por `comparar-medicoes.mjs`.

## O que foi tentado e o que ficou

| Mudança | Resultado medido | Decisão |
|---|---|---|
| Pré-carregar no `<head>` o índice do pacote, o conceito e o índice territorial em todas as rotas | Piorou o celular nas telas dominadas pelo JavaScript (a banda passa a ser disputada com os scripts); no Explorar, ganho só em parte dos cenários | **Descartada** |
| Pré-carregar só `conjuntos.json` e `evolucao.json` na aba Grupos e o índice das projeções (1,6 KB) no Explorar territorial | Grupos: −0,4 a −0,7 s; resto inalterado | **Mantida** |
| Junção do cubo territorial sem alocação por linha; acumulador por categoria sem um `Map` para cada SE, alimentador ou conjunto | Sem ganho mensurável acima do ruído; resultados idênticos (481 testes) | Mantida (menos memória e GC, sem risco) |

## Metas da missão

| Meta | Situação |
|---|---|
| Primeiros resultados no desktop ≤ 1,5 s | 14 de 20 cenários (antes e depois). Fora: Explorar territorial (1,9–2,5 s), inventário nacional e ranking por indicador (~1,95 s), Grupos comparáveis (2,04 s) |
| Primeiros resultados no celular ≤ 2,5 s | 13 de 20 cenários. Fora: Explorar territorial e inventário nacional (2,9–4,1 s), Grupos comparáveis (3,8 s) |
| Troca de filtro com cache ≤ 0,5 s | Cumprida no cenário medido (0,05 s desktop; 0,18 s celular) |
| Consultas complexas no celular ≤ 3 s | Não cumprida no Explorar por alimentador no Brasil (4,0 s) |

**As metas não estão atingidas nas telas pesadas.** O que falta é arquitetural (NUC-46) e não cabe num ajuste de frontend:

1. **Resposta inicial pronta no Explorar territorial.** Hoje o navegador baixa a projeção inteira do conceito (1,7 MB descomprimidos
   para alimentadores) e calcula a lista antes de mostrar o Top 10. Proposta: publicar, por (conceito, item, agrupamento, medida), a
   lista já ordenada com totais e o Top 10, e baixar a projeção só quando o usuário refinar. Para isso, o plano de cardinalidade tem
   de ser feito com as consultas reais e validado contra o Parquet.
2. **Grupos comparáveis por ano.** `conjuntos.json` traz 2022–2025 de uma vez (12.502 conjunto-anos). Fatiar por ano reduziria ~3/4
   do primeiro download. Como é um produto da frente DEC/FEC encerrada (com hashes auditados), só deve ser feito com a sua
   autorização, mudando apenas o empacotamento, nunca os valores.
3. **JavaScript por rota.** 0,45–0,65 MB comprimidos por página, com bibliotecas de animação e gráfico carregadas cedo. Dividir o
   código por rota é o que ainda pode baixar o piso do celular nas telas simples.
