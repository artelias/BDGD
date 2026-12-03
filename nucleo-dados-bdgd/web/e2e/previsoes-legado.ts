import type { Page } from "@playwright/test";

/** Release 04/12: com o Motor V2 como experiência principal (build de homologação/publicação), o V1 e o motor universal ficam no
 *  bloco recolhido "Motores anteriores (legado)" e o texto institucional em "Sobre o motor". Os testes do V1 e das ressalvas abrem
 *  esses blocos; no build de produção (portão fechado) eles não existem e a página é a anterior — nada a fazer. */
export async function abrirLegado(page: Page) {
  for (const id of ["previsoes-legado", "previsoes-sobre"]) {
    const d = page.getByTestId(id);
    if (await d.count()) await d.evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  }
}
