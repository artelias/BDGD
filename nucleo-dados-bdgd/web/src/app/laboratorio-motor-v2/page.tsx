import type { Metadata } from "next";
import { FlaskConical } from "lucide-react";
import { LaboratorioMotorV2 } from "@/components/pages/MotorV2Previsoes";
import { rotuloModoV2 } from "@/lib/motor-v2";

export const metadata: Metadata = { title: "Laboratório Motor V2 | Experimental" };

/** Laboratório do Motor V2: projeções experimentais por distribuidora, ativo e métrica (perfil público do termo 08). Com o
 * portão fechado a página só mostra o aviso (scripts/motor-v2-gate.mjs remove o produto de public/ e o CI recusa a exposição). */
export default function Page() {
  return (
    <div style={{ maxWidth: 1180, margin: "0 auto", paddingBottom: 80 }}>
      <header style={{ maxWidth: 900, marginBottom: 18 }}>
        <div className="eyebrow">{rotuloModoV2() === "Experimental" ? "Laboratório experimental · não homologado" : "Homologação · experimental · não homologado"}</div>
        <h1 className="display" style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <FlaskConical size={34} strokeWidth={1.6} color="var(--accent)" aria-hidden="true" />
          Laboratório Motor V2
        </h1>
        <p className="lede" style={{ marginTop: 12 }}>
          Histórico observado 2022–2025, modelo escolhido pela comparação retrospectiva, erros medidos, cobertura e cenários condicionais
          2026–2030 por distribuidora, grupo econômico, ativo e métrica. Os resultados são experimentais e não substituem os produtos publicados.
        </p>
      </header>
      <LaboratorioMotorV2 />
    </div>
  );
}
