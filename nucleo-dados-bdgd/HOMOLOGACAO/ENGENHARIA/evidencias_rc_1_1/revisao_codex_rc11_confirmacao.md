| item | situação | evidência arquivo:linha |
|---|---|---|
| MÉDIO — largura da navegação | **Resolvido.** Com fonte de sistema, “Motor V2” a 14 px, peso 540/600, ocupa aproximadamente 60 px; “HOMOLOGAÇÃO” a 10 px, peso 600, incluindo espaçamento, bordas e padding, aproximadamente 92 px. Total estimado: **60 + 92 + 18 (ícone) + 24 (gaps) + 20 (padding) ≈ 214 px**, dentro dos ≈219 px disponíveis. O E2E geométrico aprovado no Chromium a 1440 px, conforme informado, confirma o encaixe na build real. | `src/components/shell/AppShell.tsx:36`; `src/components/shell/shell.module.css:15`, `:22`, `:24`, `:27`; `src/app/globals.css:49`; `e2e/motor-v2.spec.ts:158`, `:162` |
| BAIXO — setas no checkbox “Comparar” | **Resolvido.** O handler retorna antes de interceptar teclas quando o alvo não tem `role="radio"`. Isso preserva o teclado do checkbox e mantém a navegação dos cartões. O teste acrescentado verifica que `ArrowRight` no checkbox preserva cenário e foco. | `src/components/pages/MotorV2Previsoes.tsx:106`; `e2e/motor-v2.spec.ts:55` |

Achados novos: **nenhum**. Não identifiquei regressões no diff `add77db..dd3c545`; os seletores E2E foram ajustados ao novo rótulo, inclusive a verificação de ausência em produção (`e2e/portao-producao.spec.ts:17`).

Caminhos relativos a `nucleo-dados-bdgd/web/`. Revisão somente leitura, sem rede; testes não reexecutados.

VEREDITO: APROVADO