# Explorar Infraestrutura — área (NUC-65) e rankings por indicador (NUC-66) · 03/12/2026

Branch `ux/explorar-infraestrutura`, sobre o PR #39 (NUC-65, área), que está sobre o PR #38 (Preview B). Rascunho: sem merge e sem
produção. Nenhuma base BDGD foi reprocessada: os indicadores saem dos produtos já publicados e reconciliados.

## 1. Área dos polígonos (NUC-65)

A correção de formatação é a do PR #39 (`fmtAreaObjeto`), mantida como está. Esta branch acrescenta:

| Antes | Depois |
|---|---|
| SUB em m² formatada como contagem: 6.976 das 7.757 áreas válidas apareciam como "valor inválido" | m² com a casa publicada (36.403,4) |
| CONJ em km² formatada como extensão de rede (1 casa) | km² com as casas publicadas (0,136) |
| Polígono simbólico (< 20 m²) aparecia como "—" | "N/D" com o motivo publicado pela NUC-48 (dica e leitor de tela) |
| Alerta de polígono > 1 km² não aparecia | ⚠ ao lado do valor, com o texto do alerta |
| Motivo e alerta só existiam no arquivo por DIST | Brasil, grupo e distribuidora (o arquivo de atributos é nacional) |
| Cobertura da área = cobertura de vínculo (100% enganoso) | Objetos com área ÷ objetos listados |
| Detalhe com "valor inválido" | Valor, unidade e motivo/alerta |

O CSV exporta o valor numérico original, mais `area_motivo` e `area_alerta`.

## 2. Família Infraestrutura (NUC-66)

- O grupo "Subestações e circuitos" passa a se chamar **Infraestrutura**, com **Subestações, Alimentadores e Conjuntos**, nesta ordem.
- Circuitos de alta tensão (CTAT) continuam em Alimentadores como opção secundária, "Circuitos de alta tensão (CTAT)".
- Os links antigos continuam valendo: `ativo=subestacoes`, `ativo=alimentadores`, `ativo=circuitos_at` e `ativo=conjuntos`.
- Os cartões **Todos** e **Por equipamento** e o "Analisar por" não mudaram.
- A classificação por indicador é uma seção nova do cartão Todos, abaixo da análise existente.

### O que a nova seção oferece

- **Seletor de indicador.**
- **Exibição:** Top 10 maiores, Top 10 menores ou Todos (paginado de 50 em 50).
- **Gráfico e tabela com a mesma lista e a mesma seleção.** Clicar numa barra ou linha abre o detalhe do objeto, com todos os
  indicadores dele.
- **Colunas da tabela:** posição, nome, código, distribuidora e valor com unidade.
- **Busca por nome, código ou distribuidora.** A busca não muda a posição no ranking.
- **CSV com todos os indicadores de cada objeto**, na ordem exibida.
- **Recortes:** respeita o escopo (Brasil, grupo ou distribuidora) e o recorte universal (elementos escolhidos e, no alimentador, a
  subestação via `CTMT.SUB`). Também respeita o cartão de categoria (propriedade da SE e tensão do circuito).
- **Recortes sem fonte por objeto** (município, localização ou características técnicas) bloqueiam a seção com motivo. Nunca são
  ignorados em silêncio.
- **Nota de método:** fórmula, fonte, cobertura nacional, aditividade e regra de nulos. Os indicadores indisponíveis são declarados
  com o motivo.
- **Carregamento:** o produto só é baixado quando a seção chega perto da tela, ou quando o link já pede um indicador. Assim a
  análise principal não fica mais lenta.

### Regra de valores

- Nulo no inventário significa nenhum registro vinculado ao objeto, e vale **zero comprovado**.
- Exceção: se nenhum objeto da distribuidora tem o ativo, o valor fica **N/D na distribuidora inteira**, porque zero e ausência da
  tabela não se distinguem.
- Razões só existem com denominador maior que zero. Sem denominador, N/D com motivo.
- No Top 10 menores, N/D fica fora. Em "Todos", N/D vai ao fim, com o motivo.
- Empates são ordenados pelo nome e depois pela distribuidora.

## 3. Indicadores implementados (produto `infraestrutura/indicadores/<tipo>.json`)

### Subestações (SUB) — 7.792 objetos em 71 DISTs

| Indicador | Unidade | Fórmula | Cobertura nacional | Aditivo |
|---|---|---|---:|---|
| Consumidores atendidos | UC | UCs ativas com UCBT/UCMT/UCAT.SUB = subestação | 7.792 de 7.792 | sim |
| Alimentadores | itens | CTMT com CTMT.SUB = subestação | 7.792 de 7.792 | sim |
| Rede MT associada | km | Σ COMP dos trechos SSDMT com SSDMT.SUB = subestação | 7.792 de 7.792 | sim |
| Transformadores de força | itens | EQTRAT + EQTRMT com TUC 570, via a instalação vinculada à subestação | 7.785 de 7.792 | sim |
| Equipamentos de proteção e manobra (chaves + religadores + disjuntores) | itens | EQSE TUC 160 (chave) + TUC 345 (religador) + TUC 210 (disjuntor) vinculados à subestação; N/D se algum dos três não tem registro na distribuidora | 7.724 de 7.792 | sim |
| Área física da instalação | m² | área geodésica (GRS80) do polígono original da SUB | 7.757 de 7.792 | sim |
| Municípios atendidos | municípios | municípios com km de rede MT dos alimentadores da subestação (CTMT.SUB) | 3.938 de 7.792 | não — razão ou contagem distinta: não se soma entre objetos |
| Consumidores por alimentador | UC/alimentador | consumidores ÷ alimentadores | 4.020 de 7.792 | não — razão ou contagem distinta: não se soma entre objetos |
| Rede MT por consumidor | km/UC | rede MT (km) ÷ consumidores | 5.548 de 7.792 | não — razão ou contagem distinta: não se soma entre objetos |
| Disjuntores | itens | EQSE TUC 210 vinculados | 7.724 de 7.792 | sim |
| Religadores | itens | EQSE TUC 345 vinculados | 7.791 de 7.792 | sim |
| Chaves | itens | EQSE TUC 160 vinculados | 7.792 de 7.792 | sim |
| **Potência de transformação (transformadores de força)** | — | **Indisponível:** o inventário por subestação publica a quantidade de transformadores de força, mas não a potência; a soma de POT_NOM dos EQTRAT/EQTRMT TUC 570 por SUB ainda não foi materializada nem validada (a potência publicada é a dos transformadores de distribuição, TUC 565) | — | — |

### Alimentadores (CTMT) — 27.883 objetos em 99 DISTs

| Indicador | Unidade | Fórmula | Cobertura nacional | Aditivo |
|---|---|---|---:|---|
| Extensão da rede MT | km | Σ COMP dos trechos SSDMT com SSDMT.CTMT = alimentador | 27.883 de 27.883 | sim |
| Extensão da rede BT associada | km | Σ COMP dos trechos SSDBT com SSDBT.CTMT = alimentador | 27.883 de 27.883 | sim |
| Consumidores atendidos | UC | UCs ativas com CTMT = alimentador | 27.883 de 27.883 | sim |
| Consumidores por km de rede MT | UC/km | consumidores ÷ rede MT (km) | 27.478 de 27.883 | não — razão ou contagem distinta: não se soma entre objetos |
| Transformadores associados | itens | EQTRMT TUC 565 via a instalação UNTRMT do alimentador | 27.883 de 27.883 | sim |
| Potência associada | kVA | Σ POT_NOM dos transformadores de distribuição associados | 27.883 de 27.883 | sim |
| Religadores | itens | EQSE TUC 345 vinculados | 27.883 de 27.883 | sim |
| Chaves | itens | EQSE TUC 160 vinculados | 27.883 de 27.883 | sim |
| Reguladores | itens | EQRE vinculados | 27.837 de 27.883 | sim |
| Municípios atravessados | municípios | municípios com extensão > 0 da rede MT do alimentador | 27.478 de 27.883 | não — razão ou contagem distinta: não se soma entre objetos |
| Extensão fora do município predominante | % | 1 − km no município predominante ÷ km total do alimentador (km sem município conta como fora) | 27.478 de 27.883 | não — razão ou contagem distinta: não se soma entre objetos |

### Circuitos AT (CTAT, opção secundária) — 7.465 objetos em 38 DISTs

| Indicador | Unidade | Fórmula | Cobertura nacional | Aditivo |
|---|---|---|---:|---|
| Extensão da rede AT | km | Σ COMP dos trechos SSDAT com SSDAT.CTAT = circuito | 7.464 de 7.465 | sim |
| Consumidores AT atendidos | UC | UCAT ativas com CTAT = circuito | 7.202 de 7.465 | sim |
| Geradores AT | itens | UGAT ativas com CTAT = circuito | 6.752 de 7.465 | sim |
| Municípios atravessados | municípios | municípios com extensão > 0 da rede AT do circuito | 7.148 de 7.465 | não — razão ou contagem distinta: não se soma entre objetos |
| Extensão fora do município predominante | % | 1 − km no município predominante ÷ km total do circuito | 7.148 de 7.465 | não — razão ou contagem distinta: não se soma entre objetos |

### Conjuntos (CONJ) — 3.147 objetos em 99 DISTs

| Indicador | Unidade | Fórmula | Cobertura nacional | Aditivo |
|---|---|---|---:|---|
| Extensão da rede MT | km | Σ COMP dos trechos SSDMT com SSDMT.CONJ = conjunto | 3.147 de 3.147 | sim |
| Extensão da rede BT | km | Σ COMP dos trechos SSDBT com SSDBT.CONJ = conjunto | 3.147 de 3.147 | sim |
| Consumidores | UC | UCs ativas com CONJ = conjunto | 3.147 de 3.147 | sim |
| Transformadores | itens | EQTRMT TUC 565 via a instalação vinculada ao conjunto | 3.147 de 3.147 | sim |
| Potência de transformação | kVA | Σ POT_NOM dos transformadores de distribuição do conjunto | 3.147 de 3.147 | sim |
| Área do conjunto | km² | área geodésica do polígono original da camada CONJ | 3.147 de 3.147 | sim |
| Consumidores por km² | UC/km² | consumidores ÷ área do conjunto (km²) | 3.147 de 3.147 | não — razão ou contagem distinta: não se soma entre objetos |
| Rede MT por consumidor | km/UC | rede MT (km) ÷ consumidores | 3.147 de 3.147 | não — razão ou contagem distinta: não se soma entre objetos |
| Consumidores por transformador | UC/transformador | consumidores ÷ transformadores | 3.143 de 3.147 | não — razão ou contagem distinta: não se soma entre objetos |
| Rede MT por km² | km/km² | rede MT (km) ÷ área do conjunto (km²) | 3.147 de 3.147 | não — razão ou contagem distinta: não se soma entre objetos |
| Alimentadores distintos associados | itens | COUNT DISTINCT CTMT das UCs ativas do conjunto | 3.147 de 3.147 | não — o mesmo alimentador atende vários conjuntos: não se soma |
| Subestações distintas associadas | itens | COUNT DISTINCT SUB das UCs ativas do conjunto | 3.147 de 3.147 | não — a mesma subestação atende vários conjuntos: não se soma |
| **DEC/FEC** | — | **Indisponível:** aguarda a validação dos produtos da frente de Confiabilidade (Preview C), com as competências e identidades de conjunto conferidas | — | — |


### N/D e indisponíveis, por causa

| Item | Objetos | Causa |
|---|---:|---|
| SUB · municípios atendidos | 3.772 | subestação sem alimentador vinculado (nenhum `CTMT.SUB`) |
| SUB · municípios atendidos | 82 | alimentadores sem nenhum trecho MT com geometria |
| SUB · consumidores por alimentador | 3.772 | denominador zero (SE sem alimentador; em geral SE de transmissão ou de consumidor AT) |
| SUB · rede MT por consumidor | 2.244 | denominador zero (SE sem consumidor vinculado) |
| SUB · área | 35 | polígono simbólico (< 20 m²), motivo publicado pela NUC-48 |
| SUB · proteção e disjuntores | 68 | distribuidora sem nenhum disjuntor vinculado a SE |
| SUB · potência dos transformadores de força | todos | **indisponível**: o inventário por SE não publica a potência dos trafos de força (TUC 570); a soma ainda não foi materializada nem validada |
| CTMT · consumidores/km MT, municípios, % fora do predominante | 405 | alimentador sem trecho de rede MT (km zero) |
| CTMT · reguladores | 46 | distribuidora sem regulador vinculado a alimentador |
| CONJ · consumidores por transformador | 4 | denominador zero |
| CONJ · DEC/FEC | todos | **indisponível**: aguarda a validação da frente de Confiabilidade (Preview C) |

## 4. Reconciliação

- **Objetos:** cada produto tem exatamente as linhas reais do inventário nacional, com as mesmas chaves `(DIST, código)` e os mesmos
  nomes. Os baldes sem vínculo ficam fora, com a contagem registrada.
- **Indicadores aditivos:** no ETL, a soma nacional é igual à do inventário (a publicação aborta se divergir). No Vitest, a mesma
  conferência é feita objeto a objeto e por distribuidora.
- **Razões:** recalculadas no teste a partir dos componentes publicados (tolerância relativa de 1e-10), com N/D exatamente quando
  falta denominador.
- **Área e municípios:** iguais aos produtos NUC-48/49, com o mesmo motivo publicado no N/D.
- **Ranking na tela:** igual a uma ordenação independente do arquivo publicado (E2E), no Top 10 maiores, no Top 10 menores, numa
  distribuidora e no CSV.

## 5. Desempenho antes × depois

"Antes" = build de homologação do Preview B (`5e31834`); "depois" = esta branch. Mesmo script (`scripts/medir-desempenho.mjs`), mesma
máquina e mesmo servidor com gzip.

Duas mudanças:
- **Projeção exata `{ctmt, tipo}`** para Transformadores e Seccionamento. Antes, o navegador baixava `{ctmt, tipo, a1}` (2,1 MB) e
  reduzia `a1` na CPU.
- **Menu lateral memorizado.** O indicador animado media o layout da página a cada render; no perfil de CPU, eram ~0,45 s no
  celular simulado.

**Celular simulado (4G 9/1,5 Mbps, 60 ms; CPU 4×)** — mediana de 3 aberturas a frio, cache desligado, servidor com gzip

| Cenário | Antes | Depois | JSON | MB transferidos | Requisições | CPU de tarefas (s) | Heap JS (MB) |
|---|---:|---:|---|---|---|---|---|
| Transformadores · Analisar por Subestação (Brasil) | 4,5 s | 3,9 s | 5 → 5 | 1,42 → 1,42 | 49 → 49 | 4,07 → 3,76 | 20,6 → 21,3 |
| Transformadores · Analisar por Alimentador (Brasil) | 5,1 s | 5,2 s | 5 → 5 | 1,76 → 1,66 | 49 → 49 | 4,81 → 4,91 | 34,7 → 30,3 |
| Transformadores · Analisar por Conjunto (Brasil) | 3,9 s | 3,2 s | 5 → 5 | 1,28 → 1,29 | 49 → 49 | 3,98 → 3,21 | 18,5 → 20,2 |
| Subestações · Por equipamento (Brasil, com área) | 4,8 s | 3,5 s | 4 → 5 | 0,91 → 0,97 | 40 → 41 | 4,25 → 2,80 | 15,8 → 16,8 |
| Alimentadores · cartão Todos (Brasil) | 2,1 s | 2,3 s | 3 → 3 | 0,92 → 0,92 | 48 → 48 | 2,32 → 2,76 | 13,3 → 14,5 |
| Alimentadores · ranking consumidores/km MT (Brasil) — novo | — s | 5,4 s | — → 5 | — → 3,00 | — → 49 | — → 4,43 | — → 24,6 |
| Subestações · ranking Top 10 menores consumidores/alimentador (Brasil) — novo | — s | 4,1 s | — → 5 | — → 1,53 | — → 49 | — → 3,31 | — → 17,2 |
| Conjuntos · ranking consumidores/km² (Brasil) — novo | — s | 3,2 s | — → 5 | — → 1,33 | — → 49 | — → 3,20 | — → 17,0 |
| Alimentadores · Por equipamento (Brasil) | 5,6 s | 5,5 s | 5 → 5 | 2,11 → 2,11 | 41 → 41 | 4,29 → 4,00 | 22,2 → 22,1 |

**Desktop (mesma rede, CPU 1×)** — mediana de 3 aberturas a frio, cache desligado, servidor com gzip

| Cenário | Antes | Depois | JSON | MB transferidos | Requisições | CPU de tarefas (s) | Heap JS (MB) |
|---|---:|---:|---|---|---|---|---|
| Transformadores · Analisar por Subestação (Brasil) | 3,1 s | 2,7 s | 5 → 5 | 1,56 → 1,56 | 74 → 74 | 2,03 → 2,03 | 24,3 → 24,2 |
| Transformadores · Analisar por Alimentador (Brasil) | 3,5 s | 3,2 s | 5 → 5 | 1,90 → 1,80 | 74 → 74 | 2,44 → 2,15 | 36,3 → 32,7 |
| Transformadores · Analisar por Conjunto (Brasil) | 2,4 s | 2,4 s | 5 → 5 | 1,43 → 1,43 | 74 → 74 | 1,76 → 1,81 | 21,6 → 21,6 |
| Subestações · Por equipamento (Brasil, com área) | 2,4 s | 2,5 s | 4 → 5 | 1,05 → 1,11 | 65 → 66 | 1,39 → 1,51 | 16,1 → 17,8 |
| Alimentadores · cartão Todos (Brasil) | 1,7 s | 1,7 s | 3 → 3 | 1,06 → 1,06 | 73 → 73 | 1,43 → 1,50 | 14,6 → 16,4 |
| Alimentadores · ranking consumidores/km MT (Brasil) — novo | — s | 4,1 s | — → 5 | — → 3,14 | — → 74 | — → 2,16 | — → 26,3 |
| Subestações · ranking Top 10 menores consumidores/alimentador (Brasil) — novo | — s | 2,8 s | — → 5 | — → 1,68 | — → 74 | — → 1,62 | — → 19,4 |
| Conjuntos · ranking consumidores/km² (Brasil) — novo | — s | 2,3 s | — → 5 | — → 1,47 | — → 74 | — → 1,69 | — → 19,6 |
| Alimentadores · Por equipamento (Brasil) | 3,9 s | 3,9 s | 5 → 5 | 2,25 → 2,25 | 66 → 66 | 1,90 → 1,99 | 22,3 → 22,3 |

Leitura:
- Os cenários existentes ficaram iguais ou mais rápidos, com os mesmos números.
- Alimentadores no Brasil ficou em ~5 s no celular. A mediana do "antes" nesta rodada foi 5,1 s, não os 6,6 s da rodada de 02/12;
  com 3 aberturas, a variação entre rodadas é de ~1 s.
- O ganho em Alimentadores é pequeno: 0,1 MB a menos e o heap de 34,7 → 30,3 MB.
- O ranking de alimentadores é o cenário novo mais pesado: 5,4 s e 3,0 MB, porque o produto nacional de 27.883 alimentadores tem
  0,9 MB com gzip. Ele não atrasa a análise principal, porque carrega sob demanda.
- Próximo passo, se for preciso: separar nomes e valores por indicador.

## 6. Testes (03/12, local, um processo por vez)

| Etapa | Resultado |
|---|---|
| lint · tipos · `validate:data` | 0 erros (1 aviso antigo em `filtros-universais-hooks.ts`) · ok · 260 assets ok |
| Vitest | 432/432, incluindo `infra-indicadores` (23) e `format-area-inventario` (PR #39) |
| Build de homologação | ok |
| E2E `infra-indicadores` (novo, desktop + celular) | 6/6 (1 expectativa do próprio teste corrigida: "Todos" ordena do maior para o menor) |
| E2E `nuc65-area-inventario` (PR #39) | 2/2 |
| E2E de regressão | nuc38-brasil 19 · infraestrutura-cartoes 7 · inventario-recorte 1 · inventario-controles 12 · nuc49-municipio 3 · nuc46-projecoes 5 · nuc50-bitola 2 · controles-fontes 109 · a11y 22 · tema 22, todos passando |

## 7. Correções da auditoria independente (ChatGPT, 03/12) — sem reprocessar a BDGD

| Ponto | Diagnóstico | Correção |
|---|---|---|
| P1 · população dos conjuntos (3.147 × 3.631) | Os 3.147 são exatamente os conjuntos com cadastro na BDGD 2025 e com apuração ANEEL em 2025; todos têm polígono e inventário. Os outros 484 códigos vêm do histórico de continuidade: só existem na apuração de 2022 a 2024 (último ano 2023: 403; 2024: 48; 2022: 33), não estão na BDGD 2025 nem na apuração de 2025 e provavelmente foram extintos ou renumerados | O produto publica `universo` (objetos, distribuidoras com cadastro, códigos só do histórico, com o último ano). A tela mostra os dois universos ("Universo: 3.147 conjuntos… Outros 484 códigos…"). Nada é inventado para os 484 |
| P1 · extremos de consumidores/km MT | Razão aritmeticamente correta. 1.611 alimentadores têm rede MT abaixo de 100 m; 135 deles têm consumidores (ex.: 371:SOL01S1, 4.760 UC em 9,2 m; 31:SOL01S1, 3.794 UC em 20,9 m) | Valor mantido. Numerador e denominador aparecem ao lado do quociente; ⚠ com o texto "rede MT cadastrada de apenas X m… pode refletir cadastro incompleto"; contagem de alertas no resumo; coluna `alerta_<indicador>` no CSV. O limiar de 100 m só sinaliza: não exclui do ranking |
| P1 · "fora do município predominante" | A fórmula contava km sem município como "fora" | O indicador virou dois, a partir do produto espacial exato (km por município de cada circuito): **Extensão em outros municípios (identificados)** e **Extensão sem município atribuído**. Com o predominante, as três parcelas somam 100% (conferido no Vitest). `pct_fora_predominante` deixa de existir |
| P2 · aditividade das áreas | Ausência de sobreposição entre polígonos não verificada | A nota da soma diz "área acumulada dos objetos listados, não área geográfica única" |
| Terminologia de cobertura | SUB em 71 DISTs e CTAT em 56 | O universo diz "em N das 99 distribuidoras; as demais publicaram a tabela vazia, o que não significa infraestrutura zero" |
| P2 · ordenação no navegador | Até 27.883 valores ordenados no cliente (medido: ranking CTMT em 5,4 s no celular) | Mantido; Top 10 materializado fica como evolução se a medição piorar |

Testes: Vitest `infra-indicadores` com 25 testes (novos: universo 3.147 + 484 = 3.631; alerta exatamente nas razões positivas com MT < 100 m;
três parcelas de município somando 100%; componentes das razões). E2E: numerador e denominador, alerta em 31:SOL01S1 e universo dos
conjuntos na tela.
