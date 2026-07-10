"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { DEMO_AOI_HOSPO } from "@/lib/geo";

// MapLibreはブラウザ専用のためSSRを無効化
const AoiMap = dynamic(() => import("@/components/AoiMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[360px] w-full items-center justify-center rounded-lg border border-[var(--hairline)] bg-[var(--bg-panel-raised)] text-sm text-[var(--text-muted)]">
      地図を読み込み中…
    </div>
  ),
});

type FetchStatus = "idle" | "resolving" | "loading" | "error" | "ok";

interface PanelState {
  status: FetchStatus;
  src: string | null;
  resolvedDate: string | null;
  cloudCover: number | null;
  errorMessage: string | null;
}

const INITIAL_PANEL: PanelState = {
  status: "idle",
  src: null,
  resolvedDate: null,
  cloudCover: null,
  errorMessage: null,
};

function ImagePanel({ label, targetDate, panel }: { label: string; targetDate: string; panel: PanelState }) {
  return (
    <div className="flex-1">
      <div className="mb-2 flex items-baseline justify-between">
        <span className="text-sm text-[var(--text-muted)]">{label}</span>
        <span className="font-data text-[11px] text-[var(--text-muted)]">
          {panel.resolvedDate
            ? `実際の撮影日: ${panel.resolvedDate}（雲量${panel.cloudCover?.toFixed(0)}%）`
            : `${targetDate}周辺`}
        </span>
      </div>
      <div className="aspect-square w-full overflow-hidden rounded-lg border border-[var(--hairline)] bg-[var(--bg-panel-raised)]">
        {panel.status === "resolving" && (
          <div className="flex h-full items-center justify-center px-4 text-center text-sm text-[var(--text-muted)]">
            雲量20%未満の最寄りシーンを検索中…
          </div>
        )}
        {panel.status === "loading" && (
          <div className="flex h-full items-center justify-center text-sm text-[var(--text-muted)]">
            衛星画像を取得中…
          </div>
        )}
        {panel.status === "error" && (
          <div className="flex h-full items-center justify-center px-4 text-center text-sm text-[var(--danger)]">
            {panel.errorMessage ?? "取得できませんでした。"}
          </div>
        )}
        {panel.status === "ok" && panel.src && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={panel.src} alt={`${label}の衛星画像`} className="h-full w-full object-cover" />
        )}
        {panel.status === "idle" && (
          <div className="flex h-full items-center justify-center text-sm text-[var(--text-muted)]">
            「取得」を押すと表示されます
          </div>
        )}
      </div>
    </div>
  );
}

export default function TerraLensPage() {
  const [centerLat, setCenterLat] = useState<number>(DEMO_AOI_HOSPO.centerLat);
  const [centerLon, setCenterLon] = useState<number>(DEMO_AOI_HOSPO.centerLon);
  const [locationLabel, setLocationLabel] = useState<string>(DEMO_AOI_HOSPO.name);

  const [dateBefore, setDateBefore] = useState("2021-03-01");
  const [dateAfter, setDateAfter] = useState("2024-06-01");
  const [before, setBefore] = useState<PanelState>(INITIAL_PANEL);
  const [after, setAfter] = useState<PanelState>(INITIAL_PANEL);

  function handleMapSelect(lat: number, lon: number) {
    setCenterLat(lat);
    setCenterLon(lon);
    setLocationLabel(`緯度${lat.toFixed(4)}, 経度${lon.toFixed(4)}`);
  }

  function resetToDemoAoi() {
    setCenterLat(DEMO_AOI_HOSPO.centerLat);
    setCenterLon(DEMO_AOI_HOSPO.centerLon);
    setLocationLabel(DEMO_AOI_HOSPO.name);
  }

  async function fetchOne(targetDate: string, setPanel: (p: PanelState) => void) {
    setPanel({ ...INITIAL_PANEL, status: "resolving" });

    const commonParams = {
      lat: String(centerLat),
      lon: String(centerLon),
      side: String(DEMO_AOI_HOSPO.sideMeters),
    };

    try {
      // ステップ1: 雲量20%未満の最寄りシーンを解決する
      const sceneRes = await fetch(
        `/api/scene?${new URLSearchParams({
          ...commonParams,
          date: targetDate,
          windowDays: "20",
          maxCloudCoverage: "20",
        }).toString()}`
      );
      const sceneBody = await sceneRes.json();
      if (!sceneRes.ok) {
        throw new Error(sceneBody.error ?? `シーン検索に失敗しました（HTTP ${sceneRes.status}）`);
      }

      setPanel({
        status: "loading",
        src: null,
        resolvedDate: sceneBody.date,
        cloudCover: sceneBody.cloudCover,
        errorMessage: null,
      });

      // ステップ2: 解決した撮影日ちょうどの画像を取得する（windowDays=0で厳密指定）
      const imgRes = await fetch(
        `/api/diff?${new URLSearchParams({
          ...commonParams,
          date: sceneBody.date,
          windowDays: "0",
          w: "512",
          h: "512",
        }).toString()}`
      );
      if (!imgRes.ok) {
        const body = await imgRes.json().catch(() => ({}));
        throw new Error(body.error ?? `画像取得に失敗しました（HTTP ${imgRes.status}）`);
      }
      const blob = await imgRes.blob();
      setPanel({
        status: "ok",
        src: URL.createObjectURL(blob),
        resolvedDate: sceneBody.date,
        cloudCover: sceneBody.cloudCover,
        errorMessage: null,
      });
    } catch (e) {
      setPanel({
        status: "error",
        src: null,
        resolvedDate: null,
        cloudCover: null,
        errorMessage: e instanceof Error ? e.message : String(e),
      });
    }
  }

  const isBusy = before.status === "resolving" || before.status === "loading" ||
    after.status === "resolving" || after.status === "loading";

  async function handleFetchBoth() {
    await Promise.all([fetchOne(dateBefore, setBefore), fetchOne(dateAfter, setAfter)]);
  }

  return (
    <main className="mx-auto max-w-4xl px-5 py-10 sm:px-8">
      <header className="mb-8 border-b border-[var(--hairline)] pb-6">
        <div className="mb-1 font-data text-[11px] tracking-wider text-[var(--cyan)]">
          SORA-TOOLS / DIFF
        </div>
        <h1 className="font-display text-3xl font-bold sm:text-4xl">
          この場所、どう変わった？
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--text-muted)]">
          TerraLens（W2段階） — 地図をクリックして任意の地点を選べます。
          雲量20%未満の中から目標日に最も近いシーンを自動選択して表示します。
        </p>
      </header>

      <div className="mb-4 flex items-center justify-between">
        <span className="text-sm text-[var(--text-muted)]">選択中: {locationLabel}</span>
        <button
          onClick={resetToDemoAoi}
          className="rounded-full border border-[var(--hairline)] px-3 py-1 text-[12px] text-[var(--text-muted)] transition hover:border-[var(--cyan)] hover:text-[var(--cyan)]"
        >
          HOSPOに戻す
        </button>
      </div>

      <div className="mb-6">
        <AoiMap centerLat={centerLat} centerLon={centerLon} onSelect={handleMapSelect} />
      </div>

      <div className="mb-6 grid grid-cols-2 gap-4">
        <label className="block">
          <div className="mb-1.5 text-[13px] text-[var(--text-muted)]">Before（基準日）</div>
          <input
            type="date"
            value={dateBefore}
            onChange={(e) => setDateBefore(e.target.value)}
            className="w-full rounded-md border border-[var(--hairline)] bg-[var(--bg-panel-raised)] px-3 py-2 font-data text-sm text-[var(--text-primary)] outline-none focus:border-[var(--cyan)]"
          />
        </label>
        <label className="block">
          <div className="mb-1.5 text-[13px] text-[var(--text-muted)]">After（比較日）</div>
          <input
            type="date"
            value={dateAfter}
            onChange={(e) => setDateAfter(e.target.value)}
            className="w-full rounded-md border border-[var(--hairline)] bg-[var(--bg-panel-raised)] px-3 py-2 font-data text-sm text-[var(--text-primary)] outline-none focus:border-[var(--cyan)]"
          />
        </label>
      </div>

      <button
        onClick={handleFetchBoth}
        disabled={isBusy}
        className="mb-6 rounded-full border border-[var(--amber)] bg-[var(--amber)]/10 px-5 py-2 text-sm text-[var(--amber)] transition hover:bg-[var(--amber)]/20 disabled:opacity-50"
      >
        {isBusy ? "取得中…" : "衛星画像を取得"}
      </button>

      <div className="flex flex-col gap-6 sm:flex-row">
        <ImagePanel label="Before" targetDate={dateBefore} panel={before} />
        <ImagePanel label="After" targetDate={dateAfter} panel={after} />
      </div>

      <footer className="mt-10 border-t border-[var(--hairline)] pt-6 text-[12px] text-[var(--text-muted)]">
        Contains modified Copernicus Sentinel data. 地図: &copy; OpenStreetMap contributors
        <br />
        W2実装（地図UI・雲量フィルタ付き最寄りシーン自動選択）。AI変化説明・共有URLは後続ステップ。
      </footer>
    </main>
  );
}
