"use client";
import { Download, Info } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { downloadText } from "@/components/ui/Feedback";
import { Picker } from "@/components/ui/Picker";
import { toCSV } from "@/lib/format";
import { COR_GRUPO, nf, nomeGrupo, razao, type ClustersProduto, type Destaque, type LinhaCl } from "@/lib/confiabilidade/clusters";
import type { EstadoConf } from "@/lib/confiabilidade/estado";
import type { Indice } from "@/lib/confiabilidade/tipos";
import s from "./conf.module.css";

/* NUC-41 — destaques reais por empresa × grupo (clusters.json → destaques): o conjunto da própria empresa com menor DEC ÷ limite e o
 * com menor FEC ÷ limite dentro do grupo, em 2025. Só APRESENTA o produto: escolha, razão e contagem por empresa vêm de clusters.py;
 * valores e limites vêm de conjuntos.json. A posição usa a mesma regra da aba (ordem entre os pares elegíveis do grupo, 1º = menor razão). */
export const ANO_DESTAQUES = 2025;
const PAG = 50;
type Medida = "dec" | "fec";
export interface LinhaDestaque { cl: number; dist: number; nEmpresa: number; dec: Destaque; fec: Destaque }

/** Ordem (1º = menor razão) do valor entre as razões dos pares elegíveis do grupo; mesma regra da posição do conjunto em foco. */
export const ordemNoGrupo = (razoes: number[], v: number) => razoes.filter((x) => x < v).length + 1;

/** Agrupa os 2 destaques (DEC e FEC ÷ limite) de cada par empresa × grupo. */
export function linhasDestaques(destaques: Destaque[]): LinhaDestaque[] {
  const m = new Map<string, Partial<LinhaDestaque>>();
  for (const d of destaques) {
    const k = `${d.cl}:${d.dist}`;
    const l = m.get(k) ?? { cl: d.cl, dist: d.dist, nEmpresa: d.conjuntos_da_empresa_no_grupo };
    l[d.medida === "dec_lim" ? "dec" : "fec"] = d;
    m.set(k, l);
  }
  return [...m.values()].filter((l): l is LinhaDestaque => Boolean(l.dec && l.fec));
}

export function DestaquesEmpresa({ indice, e, produto, idx }: { indice: Indice; e: EstadoConf; produto: ClustersProduto; idx: Map<string, LinhaCl> }) {
  const [distSel, setDistSel] = useState("todas"), [grupoSel, setGrupoSel] = useState("todos"), [n, setN] = useState(PAG);
  const dists = useMemo(() => new Map(indice.distribuidoras.map((d) => [d.dist, d])), [indice]);
  const todas = useMemo(() => linhasDestaques(produto.destaques), [produto]);
  // razões dos pares elegíveis por grupo em 2025 (mesmo universo de clusters.py: grupo > 0, 12 meses e limites publicados)
  const pares = useMemo(() => {
    const r = new Map<string, number[]>();
    for (const l of idx.values()) {
      if (l.ano !== ANO_DESTAQUES || typeof l.cl !== "number" || l.cl <= 0 || !l.des) continue;
      for (const k of ["dec", "fec"] as Medida[]) {
        const v = razao(l[k], l[k === "dec" ? "ld" : "lf"]);
        if (v === null) continue;
        const ch = `${l.cl}:${k}`;
        if (!r.has(ch)) r.set(ch, []);
        r.get(ch)!.push(v);
      }
    }
    return r;
  }, [idx]);
  const nomeDist = (d: number) => dists.get(d)?.nome ?? `DIST ${d}`;
  const grupos = [...new Set(todas.map((l) => l.cl))].sort((a, b) => a - b);
  const empresas = [...new Set(todas.map((l) => l.dist))].sort((a, b) => nomeDist(a).localeCompare(nomeDist(b), "pt-BR"));
  const lista = todas
    .filter((l) => (distSel === "todas" || l.dist === Number(distSel)) && (grupoSel === "todos" || l.cl === Number(grupoSel)))
    .sort((a, b) => a.cl - b.cl || nomeDist(a.dist).localeCompare(nomeDist(b.dist), "pt-BR"));
  const detalhe = (d: Destaque, k: Medida) => {
    const l = idx.get(`${d.dist}:${d.c}:${ANO_DESTAQUES}`);
    const rz = pares.get(`${d.cl}:${k}`) ?? [];
    // razão exata do conjunto (o produto publica 4 casas): evita contar o próprio conjunto como "menor" por arredondamento
    const exata = l ? razao(l[k], l[k === "dec" ? "ld" : "lf"]) : null;
    return { valor: l?.[k] as number | undefined, limite: l?.[k === "dec" ? "ld" : "lf"] as number | undefined, ordem: ordemNoGrupo(rz, exata ?? d.valor), total: rz.length, zero: l?.[k] === 0 };
  };
  const comparar = (d: Destaque) => {
    const exc = produto.excelencia[String(d.cl)];
    const b = exc?.validada && !(exc.dist === d.dist && String(exc.c) === String(d.c)) ? `${exc.dist}-${exc.c}` : null;
    e.set({ aba: "comparar", a: `${d.dist}-${d.c}`, b, bref: null, ano: ANO_DESTAQUES }, true);
  };
  const csv = () => downloadText(`confiabilidade_destaques_empresa_grupo_${ANO_DESTAQUES}.csv`, toCSV(
    ["ano", "grupo", "dist", "distribuidora", "medida", "conjunto", "codigo", "valor", "limite", "valor_div_limite", "posicao_no_grupo", "elegiveis_no_grupo", "conjuntos_elegiveis_da_empresa_no_grupo", "valor_oficial_zero"],
    lista.flatMap((l) => (["dec", "fec"] as Medida[]).map((k) => {
      const d = l[k], x = detalhe(d, k);
      return [ANO_DESTAQUES, nomeGrupo(produto, d.cl), d.dist, nomeDist(d.dist), k === "dec" ? "DEC ÷ limite" : "FEC ÷ limite", d.n, d.c, x.valor ?? null, x.limite ?? null, d.valor, x.ordem, x.total, d.conjuntos_da_empresa_no_grupo, x.zero ? "sim" : "não"];
    }))));
  const celula = (d: Destaque, k: Medida) => {
    const x = detalhe(d, k), un = k === "dec" ? " h" : "";
    return (
      <td data-testid={`dq-${k}-${d.cl}-${d.dist}`}>
        <button type="button" className={s.link} onClick={() => comparar(d)} aria-label={`Comparar ${d.n} com a excelência do grupo ${d.cl}`}>{d.n}</button>
        <span className={s.sub}>{nf(x.valor)}{un} ÷ {nf(x.limite)}{un} = <b>{Math.round(d.valor * 100)}%</b> · {x.ordem}º de {x.total}{x.zero ? " · valor oficial zero (ressalva NUC-7)" : ""}</span>
      </td>
    );
  };
  return (
    <div className={s.bloco} style={{ marginTop: 18 }} data-testid="ag-destaques">
      <div className={s.secaoTopo}><p className={s.blocoTitulo} style={{ margin: 0 }}>Destaques por empresa no grupo · {ANO_DESTAQUES}</p><span className={s.espaco} /><Button size="sm" onClick={csv} data-testid="dq-csv"><Download size={14} aria-hidden /> CSV</Button></div>
      <p className={s.blocoSub}>Conjunto de cada empresa com o menor DEC ÷ limite e o menor FEC ÷ limite dentro do grupo, entre os seus conjuntos elegíveis.</p>
      <div className={s.filtros} role="toolbar" aria-label="Filtros dos destaques">
        <Picker label="Empresa" compact width={260} value={distSel} testId="dq-empresa" searchPlaceholder="Buscar distribuidora" onChange={(v) => { setDistSel(v); setN(PAG); }}
          options={[{ value: "todas", label: "Todas as empresas" }, ...empresas.map((d) => ({ value: String(d), label: nomeDist(d), meta: dists.get(d)?.sigla }))]} />
        <Picker label="Grupo" compact width={200} value={grupoSel} testId="dq-grupo" onChange={(v) => { setGrupoSel(v); setN(PAG); }}
          options={[{ value: "todos", label: "Todos os grupos" }, ...grupos.map((g) => ({ value: String(g), label: `Grupo ${g}`, color: COR_GRUPO[g % COR_GRUPO.length] }))]} />
        <span className={s.espaco} />
        <span className="caption" data-testid="dq-contagem">{lista.length.toLocaleString("pt-BR")} empresa × grupo</span>
      </div>
      <div className={s.rolagem}>
        <table className={s.tabela} data-testid="dq-tabela">
          <thead><tr><th scope="col">Empresa</th><th scope="col">Grupo</th><th scope="col">Conjuntos elegíveis</th><th scope="col">Melhor DEC ÷ limite</th><th scope="col">Melhor FEC ÷ limite</th></tr></thead>
          <tbody>{lista.slice(0, n).map((l) => (
            <tr key={`${l.cl}:${l.dist}`} data-testid={`dq-linha-${l.cl}-${l.dist}`}>
              <td>{nomeDist(l.dist)}<span className={s.sub}>{dists.get(l.dist)?.sigla ?? l.dist}</span></td>
              <td><span aria-hidden style={{ display: "inline-block", width: 9, height: 9, borderRadius: 9, background: COR_GRUPO[l.cl % COR_GRUPO.length], marginRight: 6 }} />G{l.cl}</td>
              <td data-testid={`dq-n-${l.cl}-${l.dist}`}>{l.nEmpresa} de {(pares.get(`${l.cl}:dec`) ?? []).length}</td>
              {celula(l.dec, "dec")}{celula(l.fec, "fec")}
            </tr>))}</tbody>
        </table>
      </div>
      {lista.length > n && <p className="caption">Mostrando {n} de {lista.length.toLocaleString("pt-BR")}. <button type="button" className={s.link} onClick={() => setN(n + PAG)} data-testid="dq-mais">Mostrar mais {PAG}</button></p>}
      <p className={s.nota}><Info size={13} aria-hidden />Posição: 1º = menor razão entre os elegíveis do grupo. Ative o conjunto para compará-lo (A) com a excelência do grupo (B). Grupos sem referência validada não têm destaques.</p>
    </div>
  );
}
