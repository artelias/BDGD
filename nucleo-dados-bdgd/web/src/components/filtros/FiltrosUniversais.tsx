"use client";
import { Cable, Globe2, MapPinned, Network, X, Zap } from "lucide-react";
import { useMemo, useState } from "react";
import { Explain } from "@/components/ui/Explain";
import { MultiPick, type MultiOption } from "@/components/ui/MultiPick";
import { Segmented } from "@/components/ui/Segmented";
import { displayName, type Dataset } from "@/lib/dataset";
import {
  AREAS, CHAVES_TECNICAS, chaveInfra, lerChaveInfra, MAX_DISTS_INFRA, NIVEIS, ROTULO_UNIVERSAL, type FiltroUniversal, type NivelInfra,
} from "@/lib/filtros-universais";
import { useMunicipios } from "@/lib/filtros-universais-hooks";
import type { InventarioData } from "@/lib/types";
import f from "./filtros.module.css";

const ICONE: Record<NivelInfra, typeof Zap> = { sub: Zap, ctmt: Cable, conj: Network };

/** Rótulos legíveis dos elementos de infraestrutura a partir dos inventários carregados. */
export function rotuloInfra(ds: Dataset, inventarios: Record<number, InventarioData | undefined>, n: NivelInfra, codigo: string, multiDist = true): string {
  const k = lerChaveInfra(codigo);
  if (!k) return codigo;
  const tab = inventarios[k.dist]?.[n];
  const nome = tab ? String(tab.rows.find((r) => String(r[0]) === k.chave)?.[tab.cols.indexOf("nome")] ?? "") : "";
  const sig = multiDist ? ` · ${ds.dist(k.dist)?.sigla.replaceAll("_", " ") ?? `DIST ${k.dist}`}` : "";
  return `${nome || k.chave}${sig}`;
}

/** Opções de Subestação/Alimentador/Conjunto a partir dos inventários das DISTs (até MAX_DISTS_INFRA). Usada pela barra da
 *  Matriz e pelas Características do Explorar. */
export function opcoesInfraDe(ds: Dataset, inventarios: Record<number, InventarioData | undefined>, escopoInfra: number[], u: FiltroUniversal,
  coerentes?: Partial<Record<NivelInfra | "municipio", Set<string>>>): Record<NivelInfra, MultiOption[]> {
  const out: Record<NivelInfra, MultiOption[]> = { sub: [], ctmt: [], conj: [] };
  if (!(escopoInfra.length > 0 && escopoInfra.length <= MAX_DISTS_INFRA)) return out;
  const multi = escopoInfra.length > 1;
  for (const d of escopoInfra) {
    const inv = inventarios[d];
    if (!inv) continue;
    const sigla = ds.dist(d) ? displayName(ds.dist(d)!) : `DIST ${d}`;
    const subNome = new Map((inv.sub?.rows ?? []).map((r) => [String(r[0]), String(r[inv.sub!.cols.indexOf("nome")] ?? "")]));
    for (const n of NIVEIS) {
      const tab = inv[n];
      if (!tab) continue;
      const ic = tab.cols.indexOf("chave"), inome = tab.cols.indexOf("nome"), isub = tab.cols.indexOf("sub");
      for (const r of tab.rows) {
        const chave = String(r[ic]);
        if (CHAVES_TECNICAS.has(chave)) continue;
        const cod = chaveInfra(d, chave);
        if (coerentes?.[n] && !coerentes[n]!.has(cod) && !u[n].includes(cod)) continue;
        const nome = String(r[inome] ?? "") || chave;
        const seCad = isub >= 0 ? subNome.get(String(r[isub])) : undefined;
        out[n].push({
          value: cod, label: nome, keywords: `${chave} ${seCad ?? ""}`,
          // alimentadores agrupados pela SE do cadastro (CTMT.SUB): só navegação; os valores usam o campo CTMT de cada ativo
          group: n === "ctmt" && !multi ? (seCad ? `SE ${seCad} (cadastro)` : "Sem SE no cadastro") : multi ? sigla : undefined,
          meta: chave !== nome ? chave : undefined,
        });
      }
    }
  }
  for (const n of NIVEIS) out[n].sort((a, b) => (a.group ?? "").localeCompare(b.group ?? "") || a.label.localeCompare(b.label, "pt-BR"));
  return out;
}

/** Barra de recorte universal da Matriz Nacional. */
export function FiltrosUniversais({ ds, u, onChange, onLimpar, escopoInfra, motivoInfra, inventarios, carregandoInv, coerentes, territorial = false, testId = "universal" }: {
  ds: Dataset; u: FiltroUniversal; onChange: (p: Partial<FiltroUniversal>) => void; onLimpar: () => void;
  /** DISTs cujos elementos de infraestrutura podem ser listados (os códigos são próprios de cada DIST) */
  escopoInfra: number[]; motivoInfra?: string;
  inventarios: Record<number, InventarioData | undefined>; carregandoInv: boolean; testId?: string;
  /** códigos compatíveis com as demais seleções (relações observadas nos registros); ausente = sem restrição */
  coerentes?: Partial<Record<NivelInfra | "municipio", Set<string>>>;
  /** cubo territorial publicado: cruzamentos entre níveis, município e características ficam disponíveis */
  territorial?: boolean;
}) {
  const [querMun, setQuerMun] = useState(false);
  const mun = useMunicipios(querMun || u.municipio.length > 0);
  const multi = escopoInfra.length > 1;
  const infraOk = escopoInfra.length > 0 && escopoInfra.length <= MAX_DISTS_INFRA;

  const opMun = useMemo<MultiOption[]>(() => {
    if (!mun.lista) return [];
    const escopo = new Set(escopoInfra);
    const ok = coerentes?.municipio && (u.sub.length || u.ctmt.length || u.conj.length) ? coerentes.municipio : null;
    return mun.lista.filter((m) => u.municipio.includes(m.code) || ((!escopo.size || m.dists.some((d) => escopo.has(d))) && (!ok || ok.has(m.code))))
      .map((m) => ({ value: m.code, label: m.label, group: m.uf, keywords: m.code, meta: `${m.dists.length} DIST` }));
  }, [mun.lista, escopoInfra, u, coerentes]);

  const opInfra = useMemo(() => opcoesInfraDe(ds, inventarios, escopoInfra, u, coerentes), [escopoInfra, inventarios, ds, coerentes, u]);

  const rotMun = (c: string) => mun.porCodigo.get(c)?.label ?? c;
  const chips: Array<{ k: string; label: string; clear: () => void }> = [];
  if (u.area.length) chips.push({ k: "area", label: `${ROTULO_UNIVERSAL.area}: ${u.area.map((c) => AREAS.find((a) => a.code === c)?.label ?? c).join(" + ")}`, clear: () => onChange({ area: [] }) });
  for (const c of u.municipio) chips.push({ k: `m${c}`, label: `${ROTULO_UNIVERSAL.municipio}: ${rotMun(c)}`, clear: () => onChange({ municipio: u.municipio.filter((x) => x !== c) }) });
  for (const n of NIVEIS) for (const c of u[n]) chips.push({ k: `${n}${c}`, label: `${ROTULO_UNIVERSAL[n]}: ${rotuloInfra(ds, inventarios, n, c, true)}`, clear: () => onChange({ [n]: u[n].filter((x) => x !== c) }) });

  const area = u.area.length === 1 ? u.area[0] : "";
  const dicaInfra = !escopoInfra.length ? (motivoInfra ?? "Escolha até 12 distribuidoras para listar subestações, alimentadores e conjuntos (os códigos são próprios de cada distribuidora).")
    : escopoInfra.length > MAX_DISTS_INFRA ? `Reduza para no máximo ${MAX_DISTS_INFRA} distribuidoras para listar a infraestrutura.` : carregandoInv ? "Carregando o inventário das distribuidoras…" : undefined;

  return (
    <section className={f.bar} role="group" aria-label="Recorte universal" data-testid={testId}>
      <div className={f.row}>
        <span className={f.title}><Globe2 size={14} aria-hidden /> Recorte universal</span>
        <Segmented label="Localização" size="sm" value={area} onChange={(v) => onChange({ area: v ? [v] : [] })}
          options={[{ value: "", label: "Todas" }, ...AREAS.map((a) => ({ value: a.code, label: a.label }))]} />
        <span onPointerDown={() => setQuerMun(true)} onFocusCapture={() => setQuerMun(true)} onKeyDown={() => setQuerMun(true)} data-testid={`${testId}-mun-wrap`}>
          <MultiPick label="Município" options={opMun} value={u.municipio} onChange={(v) => onChange({ municipio: v })} icon={<MapPinned size={14} aria-hidden />} testId={`${testId}-mun`} allLabel="Todos" width={360}
            footer={mun.carregando ? <span>Carregando municípios…</span> : mun.erro ? <span role="alert">Lista de municípios indisponível: {mun.erro}</span> : <span>Municípios com registros{escopoInfra.length ? " nas distribuidoras do escopo" : ""}; código IBGE na busca.</span>} />
        </span>
        {NIVEIS.map((n) => {
          const I = ICONE[n];
          return (
            <span key={n} title={dicaInfra} style={infraOk ? undefined : { opacity: 0.55 }}>
              <MultiPick disabled={!infraOk} label={ROTULO_UNIVERSAL[n]} options={opInfra[n]} value={u[n]} onChange={(v) => onChange({ [n]: v })} icon={<I size={14} aria-hidden />}
                testId={`${testId}-${n}`} allLabel="Todos" width={380}
                footer={<span>{n === "ctmt" && !multi ? "Agrupados pela SE do cadastro do alimentador; o valor usa o campo CTMT de cada ativo." : `Valores pelo campo ${n === "sub" ? "SUB" : n === "ctmt" ? "CTMT" : "CONJ"} de cada ativo.`}</span>} />
            </span>
          );
        })}
        <Explain title="Como o recorte universal funciona" align="end" testId={`${testId}-explain`}
          tecnico={territorial
            ? "Localização (ARE_LOC) e município (MUN) sozinhos usam os cubos nacionais de cada conceito. Com subestação, alimentador ou conjunto, ou com município e localização juntos, o valor vem do cubo territorial por distribuidora: uma soma exata dos registros BDGD 2025 por SUB, CTMT, CONJ, MUN e ARE_LOC de cada registro (campo próprio ou da instalação vinculada) e pelas características essenciais do ativo, reconciliada com a base local. Não há estimativa por proporção."
            : "Localização (ARE_LOC) e município (MUN) usam os cubos exatos de cada conceito; subestação, alimentador e conjunto usam o inventário por distribuidora (campos SUB, CTMT e CONJ do próprio ativo), que publica o total do ativo por elemento. Cada valor exige uma fonte com todas as dimensões pedidas; não há estimativa por proporção."}
          ressalva={territorial
            ? "Nenhum vínculo é inferido: o cruzamento subestação × alimentador usa o SUB e o CTMT gravados em cada registro, não o cadastro CTMT.SUB. Registros sem código identificável ficam fora do recorte e a célula avisa a fração; se o ativo não tiver o campo, a célula fica indisponível. Características fora do cubo territorial também ficam indisponíveis com o motivo. As opções de cada filtro mostram só elementos que aparecem juntos com os já escolhidos."
            : "Sem fonte exata (ex.: subestação + alimentador, município + subestação, ou subestação + característica do ativo), o valor fica indisponível com o motivo. O cruzamento subestação × alimentador não é inferido do cadastro CTMT.SUB, que diverge da atribuição dos ativos."}>
          O recorte universal vale para todos os ativos da tela e é aplicado antes dos filtros de cada ativo. Combine-o com os filtros próprios de cada ativo: o resultado é a interseção dos dois.
        </Explain>
      </div>
      {chips.length > 0 && (
        <div className={f.chips} aria-label="Recorte universal aplicado" data-testid={`${testId}-chips`}>
          {chips.map((c) => <button key={c.k} type="button" className={f.chip} onClick={c.clear} aria-label={`Remover ${c.label}`}>{c.label} <X size={12} aria-hidden /></button>)}
          <button type="button" className={f.link} onClick={onLimpar} data-testid={`${testId}-limpar`}>Limpar recorte universal</button>
        </div>
      )}
    </section>
  );
}
