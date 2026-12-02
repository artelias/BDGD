"use client";
import { Cable, Globe2, MapPinned, Network, X, Zap } from "lucide-react";
import { useMemo, useState } from "react";
import { Explain } from "@/components/ui/Explain";
import { MultiPick, type MultiOption } from "@/components/ui/MultiPick";
import { Segmented } from "@/components/ui/Segmented";
import { displayName, type Dataset } from "@/lib/dataset";
import { AREAS, chaveInfra, lerChaveInfra, NIVEIS, ROTULO_UNIVERSAL, type FiltroUniversal, type NivelInfra } from "@/lib/filtros-universais";
import { useBuscaInfra, useMunicipios, type BuscaInfra } from "@/lib/filtros-universais-hooks";
import f from "./filtros.module.css";

const ICONE: Record<NivelInfra, typeof Zap> = { sub: Zap, ctmt: Cable, conj: Network };
type Busca = Partial<Record<NivelInfra, BuscaInfra | undefined>>;
export type Coerentes = Partial<Record<NivelInfra | "municipio", Set<string>>>;
/** opções exibidas por vez nos seletores nacionais (a busca alcança todas; a lista não renderiza dezenas de milhares de botões) */
export const MAX_OPCOES_VISIVEIS = 250;

const sigla = (ds: Dataset, d: number) => (ds.dist(d) ? displayName(ds.dist(d)!) : `DIST ${d}`);

/** Nome legível de um elemento "<dist>:<chave>" pelo índice nacional de busca (com a distribuidora, que desambigua códigos). */
export function rotuloInfra(ds: Dataset, busca: Busca, n: NivelInfra, codigo: string, multiDist = true): string {
  const k = lerChaveInfra(codigo);
  if (!k) return codigo;
  const r = busca[n]?.rows.find((x) => x[0] === k.dist && x[1] === k.chave);
  return `${r?.[2] || k.chave}${multiDist ? ` · ${sigla(ds, k.dist)}` : ""}`;
}

/** NUC-38: opções de Subestação/Alimentador/Conjunto do índice nacional, restritas às DISTs do escopo (Brasil = todas).
 *  Identidade (DIST, código); rótulo = nome, com a distribuidora e o código na linha. As relações observadas (coerentes)
 *  só restringem um nível quando OUTRA dimensão já tem seleção — sem isso, a lista seria cortada às DISTs já escolhidas. */
export function opcoesInfraDe(ds: Dataset, busca: Busca, escopoInfra: number[], u: FiltroUniversal, coerentes?: Coerentes): Record<NivelInfra, MultiOption[]> {
  const out: Record<NivelInfra, MultiOption[]> = { sub: [], ctmt: [], conj: [] };
  const escopo = new Set(escopoInfra);
  const multi = escopo.size !== 1;
  const subNome = new Map((busca.sub?.rows ?? []).map((r) => [`${r[0]}:${r[1]}`, r[2]]));
  for (const n of NIVEIS) {
    const b = busca[n];
    if (!b) continue;
    const outros = (["sub", "ctmt", "conj", "municipio"] as const).some((k) => k !== n && u[k].length > 0);
    const restr = outros ? coerentes?.[n] : undefined;
    for (const [d, chave, nome, sub] of b.rows) {
      if (escopo.size && !escopo.has(d)) continue;
      const cod = chaveInfra(d, chave);
      if (restr && !restr.has(cod) && !u[n].includes(cod)) continue;
      const seCad = sub ? subNome.get(`${d}:${sub}`) : undefined;
      out[n].push({
        value: cod, label: nome || chave, keywords: `${chave} ${seCad ?? ""} ${multi ? sigla(ds, d) : ""}`,
        // alimentadores agrupados pela SE do cadastro (CTMT.SUB) só numa DIST: navegação; os valores usam o campo CTMT de cada ativo
        group: n === "ctmt" && !multi ? (seCad ? `SE ${seCad} (cadastro)` : "Sem SE no cadastro") : multi ? sigla(ds, d) : undefined,
        meta: multi ? `${chave}` : chave !== nome ? chave : undefined,
      });
    }
    out[n].sort((a, b) => (a.group ?? "").localeCompare(b.group ?? "") || a.label.localeCompare(b.label, "pt-BR"));
  }
  return out;
}

/** Barra de recorte universal (Matriz Nacional e Explorar): Localização, Município, Subestação, Alimentador e Conjunto, em qualquer escopo. */
export function FiltrosUniversais({ ds, u, onChange, onLimpar, escopoInfra, coerentes, territorial = false, testId = "universal" }: {
  ds: Dataset; u: FiltroUniversal; onChange: (p: Partial<FiltroUniversal>) => void; onLimpar: () => void;
  /** DISTs do escopo (Brasil = todas): os elementos listados são os delas, identificados por (DIST, código) */
  escopoInfra: number[]; testId?: string;
  /** códigos compatíveis com as demais seleções (relações observadas nos registros); ausente = sem restrição */
  coerentes?: Coerentes;
  /** cubo territorial publicado: cruzamentos entre níveis, município e características ficam disponíveis */
  territorial?: boolean;
}) {
  const [querMun, setQuerMun] = useState(false);
  const [querInfra, setQuerInfra] = useState(false);
  const temInfra = u.sub.length + u.ctmt.length + u.conj.length > 0;
  const mun = useMunicipios(querMun || u.municipio.length > 0);
  const busca = useBuscaInfra(querInfra || temInfra);
  const multi = escopoInfra.length !== 1;

  const opMun = useMemo<MultiOption[]>(() => {
    if (!mun.lista) return [];
    const escopo = new Set(escopoInfra);
    const ok = coerentes?.municipio && temInfra ? coerentes.municipio : null;
    return mun.lista.filter((m) => u.municipio.includes(m.code) || ((!escopo.size || m.dists.some((d) => escopo.has(d))) && (!ok || ok.has(m.code))))
      .map((m) => ({ value: m.code, label: m.label, group: m.uf, keywords: m.code, meta: `${m.dists.length} DIST` }));
  }, [mun.lista, escopoInfra, u, coerentes, temInfra]);

  const opInfra = useMemo(() => opcoesInfraDe(ds, busca.data, escopoInfra, u, coerentes), [escopoInfra, busca.data, ds, coerentes, u]);

  const rotMun = (c: string) => mun.porCodigo.get(c)?.label ?? c;
  const chips: Array<{ k: string; label: string; clear: () => void }> = [];
  if (u.area.length) chips.push({ k: "area", label: `${ROTULO_UNIVERSAL.area}: ${u.area.map((c) => AREAS.find((a) => a.code === c)?.label ?? c).join(" + ")}`, clear: () => onChange({ area: [] }) });
  for (const c of u.municipio) chips.push({ k: `m${c}`, label: `${ROTULO_UNIVERSAL.municipio}: ${rotMun(c)}`, clear: () => onChange({ municipio: u.municipio.filter((x) => x !== c) }) });
  for (const n of NIVEIS) for (const c of u[n]) chips.push({ k: `${n}${c}`, label: `${ROTULO_UNIVERSAL[n]}: ${rotuloInfra(ds, busca.data, n, c, true)}`, clear: () => onChange({ [n]: u[n].filter((x) => x !== c) }) });

  const area = u.area.length === 1 ? u.area[0] : "";
  const rodapeInfra = (n: NivelInfra) => busca.loading ? <span>Carregando o índice nacional de {n === "sub" ? "subestações" : n === "ctmt" ? "alimentadores" : "conjuntos"}…</span>
    : busca.error ? <span role="alert">Índice indisponível: {busca.error}</span>
    : <span>{opInfra[n].length.toLocaleString("pt-BR")} {n === "sub" ? "subestações" : n === "ctmt" ? "alimentadores" : "conjuntos"}{multi ? ` de ${new Set(opInfra[n].map((o) => o.value.split(":")[0])).size} distribuidoras` : ""}; busque por nome, código ou distribuidora. Valores pelo campo {n === "sub" ? "SUB" : n === "ctmt" ? "CTMT" : "CONJ"} de cada ativo.</span>;

  return (
    <section className={f.bar} role="group" aria-label="Recorte universal" data-testid={testId}>
      <div className={f.row}>
        <span className={f.title}><Globe2 size={14} aria-hidden /> Recorte universal</span>
        <Segmented label="Localização" size="sm" value={area} onChange={(v) => onChange({ area: v ? [v] : [] })}
          options={[{ value: "", label: "Todas" }, ...AREAS.map((a) => ({ value: a.code, label: a.label }))]} />
        <span onPointerDown={() => setQuerMun(true)} onFocusCapture={() => setQuerMun(true)} onKeyDown={() => setQuerMun(true)} data-testid={`${testId}-mun-wrap`}>
          <MultiPick label="Município" options={opMun} value={u.municipio} onChange={(v) => onChange({ municipio: v })} icon={<MapPinned size={14} aria-hidden />} testId={`${testId}-mun`} allLabel="Todos" width={360} maxShown={MAX_OPCOES_VISIVEIS}
            footer={mun.carregando ? <span>Carregando municípios…</span> : mun.erro ? <span role="alert">Lista de municípios indisponível: {mun.erro}</span> : <span>Municípios com registros{escopoInfra.length ? " nas distribuidoras do escopo" : ""}{temInfra ? " e com a infraestrutura escolhida" : ""}; código IBGE na busca.</span>} />
        </span>
        {NIVEIS.map((n) => {
          const I = ICONE[n];
          return (
            <span key={n} onPointerDown={() => setQuerInfra(true)} onFocusCapture={() => setQuerInfra(true)} onKeyDown={() => setQuerInfra(true)} data-testid={`${testId}-${n}-wrap`}>
              <MultiPick label={ROTULO_UNIVERSAL[n]} options={opInfra[n]} value={u[n]} onChange={(v) => onChange({ [n]: v })} icon={<I size={14} aria-hidden />}
                testId={`${testId}-${n}`} allLabel="Todos" width={400} maxShown={MAX_OPCOES_VISIVEIS} footer={rodapeInfra(n)} />
            </span>
          );
        })}
        <Explain title="Como o recorte universal funciona" align="end" testId={`${testId}-explain`}
          tecnico={territorial
            ? "Localização (ARE_LOC) e município (MUN) sozinhos usam os cubos nacionais de cada conceito. Com subestação, alimentador ou conjunto, ou com município e localização juntos, o valor vem do cubo territorial por distribuidora: uma soma exata dos registros BDGD 2025 por SUB, CTMT, CONJ, MUN e ARE_LOC de cada registro (campo próprio ou da instalação/unidade vinculada) e pelas características essenciais do ativo, reconciliada com a base local. Não há estimativa por proporção. A lista de subestações, alimentadores e conjuntos vem de um índice nacional (todas as distribuidoras do escopo), identificado por distribuidora e código."
            : "Localização (ARE_LOC) e município (MUN) usam os cubos exatos de cada conceito; subestação, alimentador e conjunto usam o inventário por distribuidora (campos SUB, CTMT e CONJ do próprio ativo), que publica o total do ativo por elemento. Cada valor exige uma fonte com todas as dimensões pedidas; não há estimativa por proporção."}
          ressalva="Nenhum vínculo é inferido: o cruzamento subestação × alimentador usa o SUB e o CTMT gravados em cada registro, não o cadastro CTMT.SUB. Registros sem código identificável ficam fora do recorte e a célula avisa a fração; se o ativo não tiver o campo, a célula fica indisponível com o motivo. As opções de cada filtro mostram só elementos que aparecem juntos com os já escolhidos.">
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
