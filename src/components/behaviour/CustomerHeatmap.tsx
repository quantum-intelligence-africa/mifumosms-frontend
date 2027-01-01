// The click heatmap on a customer's own analytics page: the same view as the admin portal's, for their
// organization only. The server takes the organization from the signed-in account.
import { useCallback, useState } from "react";

import { API_CONFIG } from "@/config/api";
import { get, type RangeKey } from "@/lib/behaviourApi";
import HeatWorkspace, { type Device, type HeatmapAnswer, type PageRow } from "./HeatWorkspace";

const A = API_CONFIG.ENDPOINTS.ANALYTICS;

const query = (params: Record<string, string>) => new URLSearchParams(Object.entries(params).filter(([, v]) => v));

export default function CustomerHeatmap({ range }: { range: RangeKey }) {
  const [route, setRoute] = useState("");
  const [device, setDevice] = useState<Device>("");
  const [selected, setSelected] = useState("");
  const loadPages = useCallback((d: Device) => get<{ pages: PageRow[] }>(`${A.BEHAVIOUR_PAGES}?${query({ range, device: d })}`).then((r) => r.pages), [range]);
  const loadHeatmap = useCallback((r: string, d: Device) => get<HeatmapAnswer>(`${A.BEHAVIOUR_HEATMAP}?${query({ range, route: r, device: d })}`), [range]);
  const open = useCallback((r: string) => {
    setSelected("");
    setRoute(r);
  }, []);
  return (
    <HeatWorkspace
      period={range} loadPages={loadPages} loadHeatmap={loadHeatmap} route={route} onRoute={open}
      device={device} onDevice={setDevice} selected={selected} onSelect={setSelected}
    />
  );
}
