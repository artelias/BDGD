import type { Metadata } from "next";
import { Suspense } from "react";
import { PainelInvestimentos } from "./painel";

export const metadata: Metadata = {
  title: "Inteligência Econômica e Investimentos | ANEEL e BDGD",
  description: "Investimentos planejados e realizados no PDD, patrimônio físico BDGD, BRR divulgada, preços rastreáveis e limites metodológicos."
};
export default function Page() { return <Suspense><PainelInvestimentos/></Suspense>; }
