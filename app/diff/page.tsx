"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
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
  base64: string | null;
  resolvedDate: string | null;
  cloudCover: number | null;
  errorMessage: string | null;
}

const INITIAL_PANEL: PanelState = {
  status: "idle",
  src: null,
  base64: null,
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

/** Blob → base64文字列（data URLのプレフィックスを除いた部分）に変換する */
async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  let binary = "";
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function TerraLensPageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const initial = useMemo(() => {
    const lat = Number(searchParams.get("lat"));
    const lon = Number(searchParams.get("lon"));
    return {
      lat: Number.isFinite(lat) && lat !== 0 ? lat : DEMO_AOI_HOSPO.centerLat,
      lon: Number.isFinite(lon) && lon !== 0 ? lon : DEMO_AOI_HOSPO.centerLon,
      before: searchParams.get("before") ?? "2021-03-01",
      after: searchParams.get("after") ?? "2024-06-01",
      label: searchParams.get("loc") ?? DEMO_AOI_HOSPO.name,
    };
    // 初回マウント時のURLパラメータのみを初期値として使う
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [centerLat, setCenterLat] = useState<number>(initial.lat);
  const [centerLon, setCenterLon] = useState<number>(initial.lon);
  const [locationLabel, setLocationLabel] = useState<string>(initial.label);

  const [dateBefore, setDateBefore] = useState<string>(initial.before);
  const [dateAfter, setDateAfter] = useState<string>(initial.after);
  const [before, setBefore] = useState<PanelState>(INITIAL_PANEL);
  const [after, setAfter] = useState<PanelState>(INITIAL_PANEL);

  const [explanation, setExplanation] = useState<string | null>(null);
  const [explaining, setExplaining] = useState(false);
  const [explainError, setExplainError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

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

  async function fetchOne(targetDate: string, setPanel: (p: PanelState) => void): Promise<PanelState> {
    setPanel({ ...INITIAL_PANEL, status: "resolving" });

    const commonParams = {
      lat: String(centerLat),
      lon: String(centerLon),
      side: String(DEMO_AOI_HOSPO.sideMeters),
    };

    try {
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
        base64: null,
        resolvedDate: sceneBody.date,
        cloudCover: sceneBody.cloudCover,
        errorMessage: null,
      });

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
      const base64 = await blobToBase64(blob);
      const nextState: PanelState = {
        status: "ok",
        src: URL.createObjectURL(blob),
        base64,
        resolvedDate: sceneBody.date,
        cloudCover: sceneBody.cloudCover,
        errorMessage: null,
      };
      setPanel(nextState);
      return nextState;
    } catch (e) {
      const errState: PanelState = {
        status: "error",
        src: null,
        base64: null,
        resolvedDate: null,
        cloudCover: null,
        errorMessage: e instanceof Error ? e.message : String(e),
      };
      setPanel(errState);
      return errState;
    }
  }

  const isBusy = before.status === "resolving" || before.status === "loading" ||
    after.status === "resolving" || after.status === "loading";

  async function handleFetchBoth() {
    setExplanation(null);
    setExplainError(null);
    const [beforeResult, afterResult] = await Promise.all([
      fetchOne(dateBefore, setBefore),
      fetchOne(dateAfter, setAfter),
    ]);

    // 両方成功したら自動でAI変化説明を生成する
    if (beforeResult.status === "ok" && afterResult.status === "ok" && beforeResult.base64 && afterResult.base64) {
      await requestExplanation(beforeResult, afterResult);
    }
  }

  async function requestExplanation(beforePanel: PanelState, afterPanel: PanelState) {
    if (!beforePanel.base64 || !afterPanel.base64) return;
    setExplaining(true);
    setExplainError(null);
    try {
      const res = await fetch("/api/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          beforeImageBase64: beforePanel.base64,
          afterImageBase64: afterPanel.base64,
          beforeDate: beforePanel.resolvedDate,
          afterDate: afterPanel.resolvedDate,
          locationLabel,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body.error ?? `AI変化説明の生成に失敗しました（HTTP ${res.status}）`);
      }
      setExplanation(body.explanation);
    } catch (e) {
      setExplainError(e instanceof Error ? e.message : String(e));
    } finally {
      setExplaining(false);
    }
  }

  function handleShare() {
    const params = new URLSearchParams({
      lat: String(centerLat),
      lon: String(centerLon),
      before: dateBefore,
      after: dateAfter,
      loc: locationLabel,
    });
    const url = `${window.location.origin}${pathname}?${params.toString()}`;
    router.replace(`${pathname}?${params.toString()}`);
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  // URLに共有パラメータが最初から付いていた場合は自動で取得を開始する
  useEffect(() => {
    if (searchParams.get("lat") && searchParams.get("before")) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- URL共有パラメータ復元時の初回自動取得（意図的）
      handleFetchBoth();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
          TerraLens — 地図をクリックして任意の地点を選べます。雲量20%未満の中から目標日に最も近いシーンを自動選択し、
          AIが変化を言語化します。結果はURLで共有できます。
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

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <button
          onClick={handleFetchBoth}
          disabled={isBusy}
          className="rounded-full border border-[var(--amber)] bg-[var(--amber)]/10 px-5 py-2 text-sm text-[var(--amber)] transition hover:bg-[var(--amber)]/20 disabled:opacity-50"
        >
          {isBusy ? "取得中…" : "衛星画像を取得"}
        </button>
        <button
          onClick={handleShare}
          disabled={before.status !== "ok" || after.status !== "ok"}
          className="rounded-full border border-[var(--cyan)] px-5 py-2 text-sm text-[var(--cyan)] transition hover:bg-[var(--cyan)]/10 disabled:opacity-40"
        >
          {copied ? "URLをコピーしました" : "この結果を共有"}
        </button>
      </div>

      <div className="flex flex-col gap-6 sm:flex-row">
        <ImagePanel label="Before" targetDate={dateBefore} panel={before} />
        <ImagePanel label="After" targetDate={dateAfter} panel={after} />
      </div>

      {(explaining || explanation || explainError) && (
        <div className="mt-6 rounded-lg border border-[var(--hairline)] bg-[var(--bg-panel)] p-4">
          <div className="mb-2 font-display text-sm font-semibold text-[var(--text-muted)]">
            AIによる変化の説明
          </div>
          {explaining && (
            <p className="text-sm text-[var(--text-muted)]">生成中…</p>
          )}
          {explanation && (
            <p className="text-sm leading-relaxed text-[var(--text-primary)]">{explanation}</p>
          )}
          {explainError && (
            <p className="text-sm text-[var(--danger)]">{explainError}</p>
          )}
        </div>
      )}

      <footer className="mt-10 border-t border-[var(--hairline)] pt-6 text-[12px] text-[var(--text-muted)]">
        Contains modified Copernicus Sentinel data. 地図: &copy; OpenStreetMap contributors
        <br />
        AIによる説明は目視の補助であり、断定するものではありません。実務判断には専門家の確認を。
      </footer>
    </main>
  );
}

export default function TerraLensPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-4xl px-5 py-10 sm:px-8 text-sm text-[var(--text-muted)]">
          読み込み中…
        </main>
      }
    >
      <TerraLensPageContent />
    </Suspense>
  );
}
