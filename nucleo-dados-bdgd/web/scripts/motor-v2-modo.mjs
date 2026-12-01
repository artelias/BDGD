/** Regra única do portão do Motor V2, usada pelo next.config.mjs (variável embutida na build) e pelo motor-v2-gate.mjs
 * (cópia do perfil público). Testes: tests/motor-v2-publico.test.ts.
 *
 * "publicacao" exige VERCEL_ENV=production (ou build local explícita) E a autorização literal abaixo, que só deve ser
 * configurada depois do aceite humano do termo 08. Nenhum valor parecido abre o portão. */
export const AUTORIZACAO_PUBLICACAO = "experimental-termo-08";

/** @returns {"" | "homologacao" | "publicacao"} */
export function modoMotorV2(env = process.env) {
  const autorizada = env.MOTOR_V2_PUBLICACAO === AUTORIZACAO_PUBLICACAO;
  // produção da Vercel: SÓ a autorização literal abre; nenhuma outra variável (nem NEXT_PUBLIC_MOTOR_V2=homologacao) vale aqui
  if (env.VERCEL_ENV === "production") return autorizada ? "publicacao" : "";
  if (autorizada && env.NEXT_PUBLIC_MOTOR_V2 === "publicacao") return "publicacao";      // build local da inspeção
  if (env.NEXT_PUBLIC_MOTOR_V2 === "homologacao" || env.VERCEL_ENV === "preview") return "homologacao";
  return "";
}
