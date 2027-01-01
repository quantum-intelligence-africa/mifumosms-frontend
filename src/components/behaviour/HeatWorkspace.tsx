// Click heatmap of one page: the real interface with the clicks over it, and beside it the filters and
// the most clicked elements. Used by the admin portal (all organizations) and by the customer's own
// analytics page (theirs only); `load` decides which.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { elementName, kindName, num, pct, tx, type ElementRow } from "./format";
import HeatStage, { type HeatData, type Placement, type StageHandle } from "./HeatStage";
import "./behaviour.css";

export interface PageRow {
  route: string;
  name: string;
  feature: string;
  is_public: boolean;
  views: number;
  visitors: number;
  sessions: number;
  clicks: number;
  rage: number;
  dead: number;
  clicks_per_view: number | null;
  exit_rate: number | null;
}
export type Device = "" | "mobile" | "tablet" | "desktop";
export type HeatmapAnswer = HeatData & { elements: ElementRow[] };

interface Props {
  /** Changes whenever the period does; part of every request. */
  period: string;
  loadPages: (device: Device) => Promise<PageRow[]>;
  loadHeatmap: (route: string, device: Device) => Promise<HeatmapAnswer>;
  route: string;
  onRoute: (route: string) => void;
  device: Device;
  onDevice: (d: Device) => void;
  selected: string;
  onSelect: (key: string) => void;
  /** Below the page: the interaction table in the admin portal. */
  children?: ReactNode;
}

const SIZES = { mobile: [390, 844], tablet: [820, 1180], desktop: [1440, 900] } as const;
type Size = keyof typeof SIZES | "custom";
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(v) || min));
/** Addresses with a part that differs per record show the sample record. */
const sampleAddress = (route: string) => route.replace(/:\w+/g, "f0");

export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [NoInfer<T>, string][]; onChange: (v: NoInfer<T>) => void }) {
  return (
    <div className="ubx-choice" role="group" aria-label={label}>
      {options.map(([id, text]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function Counts({ items }: { items: [string, string | number, string?][] }) {
  return (
    <dl className="ubx-counts" style={{ "--cols": items.length > 6 ? 4 : items.length } as React.CSSProperties}>
      {items.map(([name, value, tone]) => (
        <div key={name} data-tone={tone}>
          <dt>{name}</dt>
          <dd>{typeof value === "number" ? num(value) : value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function HeatWorkspace({ period, loadPages, loadHeatmap, route, onRoute, device, onDevice, selected, onSelect, children }: Props) {
  const [pages, setPages] = useState<PageRow[] | null>(null);
  const [data, setData] = useState<HeatmapAnswer | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const [size, setSize] = useState<Size>(window.innerWidth < 700 ? "mobile" : "desktop");
  const [custom, setCustom] = useState<[number, number]>([1280, 800]);
  const [mode, setMode] = useState<"heat" | "dots">("heat");
  const [intensity, setIntensity] = useState(1);
  const [account, setAccount] = useState<"owner" | "callcenter">("owner");
  const [lang, setLang] = useState<"en" | "sw">("en");
  const [untouched, setUntouched] = useState(false);
  const [placed, setPlaced] = useState<Placement | null>(null);
  const stage = useRef<StageHandle>(null);

  useEffect(() => {
    let live = true;
    loadPages(device)
      .then((rows) => live && setPages(rows))
      .catch(() => live && setPages((old) => old ?? []));
    return () => {
      live = false;
    };
  }, [loadPages, device, period, attempt]);

  // Start on the busiest page that can be shown.
  useEffect(() => {
    if (!route && pages) onRoute(pages[0]?.route ?? "/dashboard");
  }, [route, pages, onRoute]);

  useEffect(() => {
    if (!route) return;
    let live = true;
    setState("loading");
    loadHeatmap(route, device)
      .then((d) => {
        if (!live) return;
        setData(d);
        setState("ok");
      })
      .catch(() => {
        if (!live) return;
        setData(null);
        setState("error");
      });
    return () => {
      live = false;
    };
  }, [loadHeatmap, route, device, period, attempt]);

  // Choosing a device shows that screen; "All" leaves the screen as it is.
  const pickDevice = (d: Device) => {
    onDevice(d);
    if (d) setSize(d);
  };
  const pick = (key: string) => onSelect(key === selected ? "" : key);
  useEffect(() => {
    if (selected) stage.current?.showSelected();
  }, [selected, data]);

  const page = pages?.find((p) => p.route === route);
  const [w, h] = size === "custom" ? custom : SIZES[size];
  const view = page?.is_public ? "guest" : account;
  const shown = data && data.route === route ? data : null;
  const element = shown?.elements.find((e) => e.key === selected);
  const moved = !!placed?.ready && placed.route.replace(/\/+$/, "") !== sampleAddress(route).replace(/\/+$/, "");
  const onPlaced = useCallback((p: Placement) => setPlaced((old) => (JSON.stringify(old) === JSON.stringify(p) ? old : p)), []);
  const groups = useMemo(() => {
    const used = (pages ?? []).filter((p) => p.clicks || p.views);
    return { used, rest: (pages ?? []).filter((p) => !p.clicks && !p.views) };
  }, [pages]);
  const t = shown?.totals;

  return (
    <div className="ubx">
      <Counts
        items={[
          [tx("Visitors who clicked", "Wageni waliobofya"), t ? t.visitors : "–"],
          [tx("Sessions", "Vipindi"), t ? t.sessions : "–"],
          [tx("Clicks", "Mibofyo"), t ? t.clicks : "–"],
          [tx("Rage clicks", "Mibofyo ya hasira"), t ? t.rage : "–", "rage"],
          [tx("Potential dead clicks", "Huenda haikujibu"), t ? t.dead : "–", "dead"],
        ]}
      />
      <div className="ubx-main">
        <section className="ubx-left" aria-label={tx("Page with clicks", "Ukurasa wenye mibofyo")}>
          <div className="ubx-bar">
            <select className="ubx-pages" aria-label={tx("Page", "Ukurasa")} value={route} onChange={(e) => onRoute(e.target.value)}>
              {route && !page && <option value={route}>{route}</option>}
              {groups.used.map((p) => (
                <option key={p.route} value={p.route}>{`${p.name}  ·  ${p.route}  ·  ${num(p.clicks)} ${tx("clicks", "mibofyo")}`}</option>
              ))}
              {groups.rest.length > 0 && (
                <optgroup label={tx("No visits in this period", "Hakuna ziara kipindi hiki")}>
                  {groups.rest.map((p) => (
                    <option key={p.route} value={p.route}>{`${p.name}  ·  ${p.route}`}</option>
                  ))}
                </optgroup>
              )}
            </select>
            <Choice label={tx("Show as", "Onyesha kama")} value={mode} onChange={setMode} options={[["heat", tx("Heatmap", "Ramani ya joto")], ["dots", tx("Click dots", "Nukta")]]} />
          </div>

          {state === "error" && (
            <p className="ubx-note" role="alert">
              {tx("The clicks could not be loaded.", "Mibofyo haikuweza kupakiwa.")}{" "}
              <button type="button" className="ubx-link" onClick={() => setAttempt((n) => n + 1)}>{tx("Try again", "Jaribu tena")}</button>
            </p>
          )}
          {moved && (
            <p className="ubx-note">
              {tx("The preview is now on", "Mwonekano sasa uko kwenye")} <b>{placed!.route}</b>.{" "}
              <button type="button" className="ubx-link" onClick={() => onRoute(placed!.route.replace(/\/f0(?=\/|$)/, "/:id"))}>
                {tx("Show that page's clicks", "Onyesha mibofyo ya ukurasa huo")}
              </button>
            </p>
          )}
          {state === "ok" && t?.clicks === 0 && (
            <p className="ubx-note">{tx("No clicks were recorded on this page with these filters.", "Hakuna mibofyo iliyorekodiwa kwenye ukurasa huu kwa vichujio hivi.")}</p>
          )}

          {route && (
            <HeatStage
              ref={stage}
              data={shown}
              route={sampleAddress(route)}
              width={w}
              height={h}
              mode={mode}
              intensity={intensity}
              view={view}
              lang={lang}
              selected={selected}
              showUntouched={untouched}
              title={`${page?.name ?? route}, ${tx("preview with sample data", "mwonekano wenye data ya mfano")}`}
              onPlaced={onPlaced}
            />
          )}

          <div className="ubx-legend">
            {mode === "heat" ? (
              <>
                <span>{tx("Fewer", "Chache")}</span>
                <i className="ubx-scale" />
                <span>
                  {tx("More", "Nyingi")}
                  {placed?.hottest ? ` (${num(placed.hottest)} ${tx("in the busiest spot", "mahali penye mibofyo mingi")})` : ""}
                </span>
                <label>
                  {tx("Intensity", "Ukali")}
                  <input type="range" min={0.5} max={4} step={0.25} value={intensity} onChange={(e) => setIntensity(Number(e.target.value))} />
                </label>
              </>
            ) : (
              <>
                <span><i className="ubx-dot" /> {tx("Click", "Mbofyo")}</span>
                <span><i className="ubx-dot" data-tone="dead" /> {tx("Potential dead click", "Huenda haikujibu")}</span>
                <span><i className="ubx-dot" data-tone="rage" /> {tx("Rage click", "Mbofyo wa hasira")}</span>
              </>
            )}
          </div>

          {shown && placed?.ready && !moved && t!.clicks > 0 && <Coverage data={shown} placed={placed} stage={stage} lang={lang} setLang={setLang} />}
        </section>

        <aside className="ubx-right">
          <h3>{tx("Device", "Kifaa")}</h3>
          <Choice
            label={tx("Clicks from", "Mibofyo kutoka")}
            value={device}
            onChange={pickDevice}
            options={[["", tx("All", "Zote")], ["mobile", tx("Mobile", "Simu")], ["tablet", "Tablet"], ["desktop", "Desktop"]]}
          />
          <h3>{tx("Screen shown", "Skrini inayoonyeshwa")}</h3>
          <Choice
            label={tx("Screen shown", "Skrini inayoonyeshwa")}
            value={size}
            onChange={setSize}
            options={[["mobile", "390×844"], ["tablet", "820×1180"], ["desktop", "1440×900"], ["custom", tx("Custom", "Nyingine")]]}
          />
          {size === "custom" && (
            <div className="ubx-size">
              {[0, 1].map((i) => (
                <input
                  key={`${i}-${custom[i]}`}
                  type="number"
                  aria-label={i ? tx("Height", "Urefu") : tx("Width", "Upana")}
                  defaultValue={custom[i]}
                  onBlur={(e) => {
                    const v = clamp(Number(e.target.value), i ? 400 : 320, i ? 2400 : 2560);
                    setCustom((c) => (i ? [c[0], v] : [v, c[1]]));
                  }}
                  onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                />
              ))}
            </div>
          )}
          <div className="ubx-pair">
            {!page?.is_public && (
              <label>
                {tx("Account", "Akaunti")}
                <select value={account} onChange={(e) => setAccount(e.target.value as typeof account)}>
                  <option value="owner">{tx("All services", "Huduma zote")}</option>
                  <option value="callcenter">{tx("Call center only", "Kituo cha simu tu")}</option>
                </select>
              </label>
            )}
            <label>
              {tx("Language", "Lugha")}
              <select value={lang} onChange={(e) => setLang(e.target.value as typeof lang)}>
                <option value="en">English</option>
                <option value="sw">Kiswahili</option>
              </select>
            </label>
          </div>

          <h3>{tx("Most clicked elements", "Vipengele vinavyobofywa zaidi")}</h3>
          {shown && shown.elements.length === 0 && <p className="ubx-dim">{tx("None in this period.", "Hakuna kipindi hiki.")}</p>}
          <ol className="ubx-elements">
            {shown?.elements.map((e) => (
              <li key={e.key}>
                <button type="button" aria-pressed={e.key === selected} onClick={() => pick(e.key)}>
                  <span>{elementName(e)}</span>
                  <b>{num(e.clicks)}</b>
                  <small>
                    {kindName(e.type)} · {pct(e.clicks, t!.clicks)}
                    {e.rage > 0 && <em data-tone="rage"> · {e.rage} {tx("rage", "hasira")}</em>}
                    {e.dead > 0 && <em data-tone="dead"> · {e.dead} {tx("potential dead", "huenda haikujibu")}</em>}
                  </small>
                </button>
                {e.key === selected && element && <Selected element={element} placed={placed} />}
              </li>
            ))}
          </ol>

          <label className="ubx-check">
            <input type="checkbox" checked={untouched} onChange={(e) => setUntouched(e.target.checked)} />
            {tx("Outline what nobody clicked", "Onyesha visivyobofywa na mtu")}
            {placed ? ` (${placed.untouched.length})` : ""}
          </label>
          {untouched && placed && placed.untouched.length > 0 && <p className="ubx-dim">{placed.untouched.slice(0, 20).map((u) => u.label).join(", ")}</p>}
        </aside>
      </div>
      {children}
    </div>
  );
}

function Selected({ element: e, placed }: { element: ElementRow; placed: Placement | null }) {
  const where = {
    none: "",
    shown: tx("Outlined on the page.", "Kimeonyeshwa kwenye ukurasa."),
    offscreen: tx("On this page, but scrolled away or covered now.", "Kipo kwenye ukurasa, lakini hakionekani sasa."),
    closed: tx("Inside a dialog or menu that is closed. Open it below the page.", "Kimo ndani ya dirisha au menyu iliyofungwa. Ifungue chini ya ukurasa."),
    unmatched: e.historical
      ? tx("Recorded by the earlier tracker. Its place cannot be confirmed, so it is not drawn.", "Kilirekodiwa na kifuatiliaji cha zamani. Mahali pake hapawezi kuthibitishwa, hivyo hakijachorwa.")
      : tx("Not found on the page as shown. It may have been moved or removed, or it belongs to another tab, account or language.", "Hakijapatikana kwenye ukurasa ulioonyeshwa. Huenda kimehamishwa au kuondolewa, au ni cha kichupo, akaunti au lugha nyingine."),
  }[placed?.selected ?? "none"];
  return (
    <p className="ubx-picked">
      {num(e.visitors)} {tx("visitors", "wageni")}, {num(e.rage)} {tx("rage", "hasira")}, {num(e.dead)} {tx("potential dead", "huenda haikujibu")}. {where}
    </p>
  );
}

/** Says where every click went, so a picture that shows only part of them never looks complete. */
function Coverage({ data, placed: p, stage, lang, setLang }: { data: HeatData; placed: Placement; stage: React.RefObject<StageHandle>; lang: string; setLang: (l: "en" | "sw") => void }) {
  const rows: [number, string, ReactNode?][] = [
    [p.shown, tx("drawn on the page", "imechorwa kwenye ukurasa")],
    [p.offscreen, tx("scrolled away or covered; scroll the page to see them", "haionekani sasa; sogeza ukurasa kuiona")],
    [
      p.closed,
      tx("in dialogs and menus that are closed", "ndani ya madirisha na menyu zilizofungwa"),
      p.layers.filter((l) => l.canOpen).slice(0, 4).map((l) => (
        <button key={l.key} type="button" className="ubx-link" onClick={() => stage.current?.openLayer(l.key)}>
          {tx("Open", "Fungua")} {l.role} ({num(l.clicks)})
        </button>
      )),
    ],
    [
      p.otherLanguage,
      tx("made in the other language", "ilifanywa kwa lugha nyingine"),
      <button key="l" type="button" className="ubx-link" onClick={() => setLang(lang === "en" ? "sw" : "en")}>{tx("Switch language", "Badilisha lugha")}</button>,
    ],
    [p.otherDevice, tx("made on another kind of screen, where this page looks different; choose that device to see them", "ilifanywa kwenye skrini ya aina nyingine; chagua kifaa hicho kuiona")],
    [p.otherTab, tx("on another tab of this page", "kwenye kichupo kingine cha ukurasa huu"), p.tabs.join(", ")],
    [p.unmatched, tx("unmatched: the element was not found on the page as shown", "haijalinganishwa: kipengele hakijapatikana kwenye ukurasa ulioonyeshwa")],
    [p.historical, tx("historical: recorded before exact positions were kept, so not drawn", "ya zamani: ilirekodiwa kabla ya mahali halisi kuhifadhiwa, hivyo haijachorwa")],
  ];
  return (
    <ul className="ubx-coverage">
      {rows.filter((r) => r[0] > 0).map(([n, text, extra]) => (
        <li key={text}>
          <b>{num(n)}</b> {text} {extra}
        </li>
      ))}
      {data.truncated && (
        <li>
          {tx(`The picture uses the latest ${num(data.covered)} of ${num(data.totals.clicks)} clicks. All totals count every click.`, `Picha inatumia mibofyo ${num(data.covered)} ya karibuni kati ya ${num(data.totals.clicks)}. Jumla zote zinahesabu kila mbofyo.`)}
        </li>
      )}
    </ul>
  );
}
