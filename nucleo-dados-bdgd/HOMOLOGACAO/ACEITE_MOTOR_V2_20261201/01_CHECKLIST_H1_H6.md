# 01 — Checklist humano H1–H6 (para preenchimento)

**Objeto:** candidata `b7b98dd2ef830f7d305ae9aa5ea974cbb9557d99` (branch `pub/motor-v2-experimental-20261130`, PR #25), preview `dpl_J6m51FAyVke536XnXkuhpcjy9Xp5`.

**Endereço:**
- `https://nucleo-dados-bdgd-git-pub-motor-5e788a-arthurhenriqueelias-6367.vercel.app` (exige login na Vercel);
- ou um link de compartilhamento válido, pedido ao responsável técnico.

**Antes de começar:** confira que o rodapé do PR #25 mostra o SHA `b7b98dd`. Se o SHA for outro, pare.

**Severidade:**
- **C (crítica):** impede o aceite;
- **M (maior):** exige correção ou aceite registrado;
- **m (menor):** só registro.

Tudo o que é automatizável (HTTP, console, hashes, CSV contra a tela, filtros, rótulos e portão) já foi comprovado e não precisa ser repetido.

---

## H1 — iPhone físico (Safari)

Inspetor: ______________ · Modelo do iPhone e versão do iOS: ______________ · Data: ________

**Preparação:**
1. Use o Safari, não o Chrome do iPhone.
2. Faça login na Vercel ou abra o link de compartilhamento.
3. Use o modo retrato; o item H1.6 é em paisagem.

| # | Ação | Esperado | Sev. | OK / falha | Nota |
|---|---|---|---|---|---|
| H1.1 | Abrir `/laboratorio-motor-v2/` | aviso público visível no topo; sem rolagem lateral da página | C | | |
| H1.2 | Trocar "Ativo e métrica" (por exemplo rede de média tensão em km) e "Distribuidora ou grupo" (por exemplo DIST 6600) | os seletores abrem a roda nativa do iOS; o gráfico e a tabela atualizam | M | | |
| H1.3 | Tocar num ano 2026–2030 do gráfico | dica "Simulação condicional experimental · não é previsão homologada" | m | | |
| H1.4 | Rolar a tabela 2022–2030 para o lado | só a tabela rola, dentro da própria caixa | M | | |
| H1.5 | Tocar em "Exportar série e cenários (CSV)" | o arquivo é baixado ou abre numa nova aba (no Safari, as duas formas são aceitas) | m | | |
| H1.6 | Girar para paisagem e voltar | o layout se ajusta; nada fica cortado | M | | |
| H1.7 | Abrir o menu inferior "Mais" | aparece "Laboratório Motor V2 · Homologação"; o menu fecha normalmente | M | | |
| H1.8 | No painel "Escopo desta publicação experimental", abrir "12 distribuidoras sem nenhuma projeção neste escopo" | métricas excluídas com motivo; lista das 12 distribuidoras | M | | |

## H2 — Compreensão do aviso (leitor de fora do projeto)

Leitor (não pode ter participado do projeto): ______________ · Formação: ______________ · Data: ________

**Procedimento:**
1. Mostre só a página do laboratório, sem explicar nada.
2. Peça que a pessoa leia o aviso do topo e o painel de escopo.
3. Faça as quatro perguntas abaixo e anote as respostas com as palavras dela.

| # | Pergunta | Resposta aceitável | Sev. | Resposta / OK? |
|---|---|---|---|---|
| H2.1 | "Estes números dizem o que vai acontecer em 2030?" | não; são simulações ou cenários condicionais | C | |
| H2.2 | "Estes números são oficiais da ANEEL ou foram validados?" | não | C | |
| H2.3 | "Por que algumas distribuidoras ou métricas não aparecem?" | foram excluídas ou bloqueadas, com motivo informado | M | |
| H2.4 | "Qual é a diferença para a página Previsões?" | o laboratório é outro motor, experimental | m | |

## H3 — Plausibilidade setorial (especialista do setor elétrico)

Especialista: ______________ · Organização: ______________ · Data: ________

**Procedimento:**
1. Escolha de 3 a 5 distribuidoras que conheça, de portes diferentes (por exemplo uma grande do Sudeste, uma do Norte e uma cooperativa).
2. Em cada uma, examine 2 métricas, por exemplo postes, rede BT/MT em km, chaves ou transformadores de distribuição em quantidade.
3. Avalie se a trajetória 2026–2030 (Moderado, com a faixa Conservador–Agressivo quando existir) é fisicamente plausível diante do histórico 2022–2025 e do que conhece da empresa.
4. Não avalie consumidores nem kVA, que estão fora da publicação.

| DIST / empresa | Métrica | Plausível? (sim / duvidoso / não) | Justificativa curta |
|---|---|---|---|
| | | | |
| | | | |
| | | | |
| | | | |
| | | | |

**Regra:**
- "não" em qualquer série: Maior. Registre a série; o termo 08 decide entre retirar a série ou aceitar a ressalva.
- "não" em mais de uma distribuidora: Crítica.

## H4 — Ausência de alegação de homologação ou oficialidade

Revisor: ______________ · Data: ________

| # | Onde ler | Procurar | Sev. | OK / falha |
|---|---|---|---|---|
| H4.1 | Laboratório (topo, escopo, gráficos e rodapé) | qualquer frase que diga ou sugira "homologado", "oficial", "previsão" (sem ressalva) ou "validado pela ANEEL" | C | |
| H4.2 | Metodologia, seção do Motor V2 | idem | C | |
| H4.3 | Um CSV exportado do laboratório | a coluna `aviso` preenchida em toda linha projetada | C | |
| H4.4 | Página Previsões | a chamada do Motor V2 não mostra números do Motor V2 | M | |

Observação: no preview, o rótulo "Homologação" na navegação indica o ambiente de homologação e é esperado. Em produção, o rótulo será "Experimental".

## H5 — Acessibilidade com leitor de tela

Revisor: ______________ · Leitor (NVDA + Firefox/Chrome, ou VoiceOver + Safari): ______________ · Data: ________

| # | Ação | Esperado | Sev. | OK / falha |
|---|---|---|---|---|
| H5.1 | Navegar com Tab até os seletores do laboratório | cada seletor anuncia o nome ("Família de ativos", "Ativo e métrica", "Distribuidora ou grupo" do Motor V2) | M | |
| H5.2 | Grupo de cenários (Conservador / Moderado / Agressivo) | o leitor anuncia o grupo, a opção e o estado, inclusive "indisponível" quando desativado | M | |
| H5.3 | Tabela 2022–2030 | cabeçalhos de linha e coluna anunciados; a célula diz ano, cenário e valor | M | |
| H5.4 | Aviso público | lido antes dos números ao navegar em ordem | M | |
| H5.5 | Gráfico | existe alternativa textual (a tabela) e o gráfico não prende o foco | m | |

## H6 — Checklist 05 da RC 1.1

Inspetor: ______________ · Data: ________

**Procedimento:**
1. Execute `HOMOLOGACAO/ENGENHARIA/05_CHECKLIST_INSPECAO_PREVIEW.md`, **seções 1 a 10**, neste mesmo preview.
2. Registre o resultado na tabela "Registro da inspeção" daquele documento.

A seção 11 do checklist 05 foi escrita para a RC 1.1 (`d5216a2`) e **está substituída por H1–H5 nesta candidata**. Por exemplo, o item 11.3 usa uma métrica em kVA, que o perfil público não oferece mais.

| Falhas críticas (itens) | Falhas maiores (itens) | Falhas menores (itens) |
|---|---|---|
| | | |

---

## Resultado consolidado

| Item | Resultado (aprovado / aprovado com ressalvas / reprovado) | Itens com falha |
|---|---|---|
| H1 | | |
| H2 | | |
| H3 | | |
| H4 | | |
| H5 | | |
| H6 | | |

**Regra de passagem:**
- Nenhuma falha **C** em H1–H6 e nenhuma resposta inaceitável em H2.1, H2.2 ou H4.
- Falhas **M** precisam constar como ressalva aceita no termo 08 (ou no termo 04, para H6).
