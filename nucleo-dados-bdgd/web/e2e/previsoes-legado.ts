import type { Page } from "@playwright/test";

/** Release 04/12: com o Motor V2 como experiência principal (build de homologação/publicação), o V1 e o motor universal ficam no
 *  bloco recolhido "Motores anteriores (legado)". Os testes do V1 abrem esse bloco; no build de produção (portão fechado) ele não
 *  existe e a página é a anterior — nada a fazer. */
export async function abrirLegado(page: Page) {
  const d = page.getByTestId("previsoes-legado");
  if (await d.count()) await d.evaluate((el) => { (el as HTMLDetailsElement).open = true; });
}
