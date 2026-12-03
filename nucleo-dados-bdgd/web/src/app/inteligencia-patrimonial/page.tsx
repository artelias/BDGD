import type { Metadata } from "next";
import { Suspense } from "react";
import { Inteligencia } from "./painel";

export const metadata: Metadata = { title: "Inteligência Patrimonial | Preços e infraestrutura" };
export default function Page() { return <Suspense><Inteligencia /></Suspense>; }
