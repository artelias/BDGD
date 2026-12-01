/** Exportação estática: o portal serve apenas JSON/GeoJSON agregados versionados (sem servidor, sem banco). */
// Portão do Motor V2 (scripts/motor-v2-modo.mjs + motor-v2-gate.mjs): fechado por padrão; aberto em homologação (preview)
// ou, na produção, somente com a autorização explícita do termo 08. Aberto, serve só o perfil público filtrado.
import { modoMotorV2 } from "./scripts/motor-v2-modo.mjs";

const nextConfig = {
  output: "export",
  env: { NEXT_PUBLIC_MOTOR_V2: modoMotorV2() },
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
};
export default nextConfig;
