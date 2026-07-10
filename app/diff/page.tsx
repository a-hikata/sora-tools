"use client";

import { useState } from "react";
import { DEMO_AOI_HOSPO } from "@/lib/geo";

type FetchStatus = "idle" | "loading" | "error" | "ok";

function ImagePanel({
  label,
  date,
  src,
  status,
}: {
  label: string;
  date: string;
  src: string | null;
  status: FetchStatus;
}) {
  return (
    <div className="flex-1">
      <div className="mb-2 flex items-baseline justify-between">
        <span className="text-sm text-[var(--text-muted)]">{label}</span>
        <span className="font-data text-[11px] text-[var(--text-muted)]">{date}周辺</span>
      </div>
      <div className="aspect-square w-full overflow-hidden rounded-lg border border-[var(--hairline)] bg-[var(--bg-panel-raised)]">
        {status === "loading" && (
          <div className="flex h-full items-center justify-center text-sm text-[var(--text-muted)]">
            衛星画像を取得中…
          </div>
        )}
        {status === "error" && (
          <div className="flex h-full items-center justify-center px-4 text-center text-sm text-[var(--danger)]">
            取得できませんでした。雲量やCDSE認証設定を確認してください。
          </div>
        )}
        {status === "ok" && src && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={`${label}の衛星画像`} className="h-full w-full object-cover" />
        )}
        {status === "idle" && (
          <div className="flex h-full items-center justify-center text-sm text-[var(--text-muted)]">
            「取得」を押すと表示されます
          </div>
        )}
      </div>
    </div>
  );
}

export default function TerraLensPage() {
  const [dateBefore, setDateBefore] = useState("2021-03-01");
  const [dateAfter, setDateAfter] = useState("2024-06-01");
  const [beforeSrc, setBeforeSrc] = useState<string | null>(null);
  const [afterSrc, setAfterSrc] = useState<string | null>(null);
  const [beforeStatus, setBeforeStatus] = useState<FetchStatus>("idle");
  const [afterStatus, setAfterStatus] = useState<FetchStatus>("idle");
  const [errorDetail, setErrorDetail] = useState<string | null>(null);

  async function fetchOne(
    date: string,
    setSrc: (s: string) => void,
    setStatus: (s: FetchStatus) => void
  ) {
    setStatus("loading");
    try {
      const params = new URLSearchParams({
        lat: String(DEMO_AOI_HOSPO.centerLat),
        lon: String(DEMO_AOI_HOSPO.centerLon),
        side: String(DEMO_AOI_HOSPO.sideMeters),
        date,
        windowDays: "20",
        w: "512",
        h: "512",
      });
      const res = await fetch(`/api/diff?${params.toString()}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      const blob = await res.blob();
      setSrc(URL.createObjectURL(blob));
      setStatus("ok");
    } catch (e) {
      setErrorDetail(e instanceof Error ? e.message : String(e));
      setStatus("error");
    }
  }

  async function handleFetchBoth() {
    setErrorDetail(null);
    await Promise.all([
      fetchOne(dateBefore, setBeforeSrc, setBeforeStatus),
      fetchOne(dateAfter, setAfterSrc, setAfterStatus),
    ]);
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
          TerraLens（W1段階） — {DEMO_AOI_HOSPO.name}
          を固定AOIとして、2時点のSentinel-2トゥルーカラー画像を並べます。
          地図での任意地点指定・AI変化説明・共有URLはこの後のステップで追加します。
        </p>
      </header>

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
        disabled={beforeStatus === "loading" || afterStatus === "loading"}
        className="mb-6 rounded-full border border-[var(--amber)] bg-[var(--amber)]/10 px-5 py-2 text-sm text-[var(--amber)] transition hover:bg-[var(--amber)]/20 disabled:opacity-50"
      >
        {beforeStatus === "loading" || afterStatus === "loading" ? "取得中…" : "衛星画像を取得"}
      </button>

      {errorDetail && (
        <div className="mb-6 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-4 py-3 text-sm text-[var(--danger)]">
          {errorDetail}
        </div>
      )}

      <div className="flex flex-col gap-6 sm:flex-row">
        <ImagePanel label="Before" date={dateBefore} src={beforeSrc} status={beforeStatus} />
        <ImagePanel label="After" date={dateAfter} src={afterSrc} status={afterStatus} />
      </div>

      <footer className="mt-10 border-t border-[var(--hairline)] pt-6 text-[12px] text-[var(--text-muted)]">
        Contains modified Copernicus Sentinel data.
        <br />
        W1ゴール実装（固定AOI・2時点表示）。地図UI・AI変化説明・共有URLは後続ステップ。
      </footer>
    </main>
  );
}
