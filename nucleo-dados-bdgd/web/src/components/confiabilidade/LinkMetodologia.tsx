"use client";
import type { ReactNode } from "react";
import type { EstadoConf } from "@/lib/confiabilidade/estado";
import s from "./conf.module.css";

/** Link contextual das telas do DEC/FEC para a seção correspondente da aba Metodologia (explicações extensas ficam só lá). */
export function LinkMetodologia({ e, secao, children = "Como é calculado →" }: { e: EstadoConf; secao: string; children?: ReactNode }) {
  const ir = () => {
    e.set({ aba: "metodologia" }, true);
    let tentativas = 0;
    const rolar = () => {
      const el = document.getElementById(secao);
      if (el) el.scrollIntoView({ block: "start" });
      else if (tentativas++ < 50) window.setTimeout(rolar, 100);
    };
    window.setTimeout(rolar, 50);
  };
  return <button type="button" className={s.link} onClick={ir} data-testid={`conf-link-${secao}`}>{children}</button>;
}
