import type { MenuItem } from "@/lib/types";

/* Família Infraestrutura (antes "Subestações e circuitos"): três itens principais — Subestações, Alimentadores e Conjuntos.
 * Os circuitos de alta tensão (CTAT) continuam acessíveis como opção secundária dentro de Alimentadores (NUC-38: mesma entrada,
 * escolha do nível no painel). Entidades, chaves e regras continuam separadas; as URLs antigas (ativo=alimentadores,
 * ativo=circuitos_at, ativo=subestacoes, ativo=conjuntos) continuam valendo. */
export const CIRCUITOS: Array<{ id: string; label: string }> = [{ id: "alimentadores", label: "Alimentadores (média tensão · CTMT)" }, { id: "circuitos_at", label: "Circuitos de alta tensão (CTAT)" }];
export const ehCircuito = (id: string) => CIRCUITOS.some((c) => c.id === id);
export const FAMILIA_INFRA = "Infraestrutura";
const ORDEM_INFRA = ["subestacoes", "alimentadores", "conjuntos"];
export function menuUnificado(menu: Array<{ grupo: string; itens: MenuItem[] }>): Array<{ grupo: string; itens: MenuItem[] }> {
  return menu.map((g) => {
    const tem = CIRCUITOS.every((c) => g.itens.some((i) => i.id === c.id));
    if (!tem) return g;
    const itens = g.itens.filter((i) => i.id !== "circuitos_at")
      .sort((a, b) => (ORDEM_INFRA.indexOf(a.id) + 1 || 99) - (ORDEM_INFRA.indexOf(b.id) + 1 || 99));
    return { grupo: FAMILIA_INFRA, itens };
  });
}
