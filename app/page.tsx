import Link from "next/link";

export default function PortalHome() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-20">
      <div className="mb-1 font-data text-[11px] tracking-wider text-[var(--cyan)]">
        SORA-TOOLS
      </div>
      <h1 className="font-display text-3xl font-bold sm:text-4xl">
        個人開発の宇宙系ツール群
      </h1>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-[var(--text-muted)]">
        直列に、1本ずつ公開していく開発ポートフォリオ。まずは OrbitCalc から。
      </p>

      <div className="mt-8 space-y-4">
        <Link
          href="/calc"
          className="block rounded-xl border border-[var(--hairline)] bg-[var(--bg-panel)] p-5 transition hover:border-[var(--cyan)]"
        >
          <div className="font-data text-[11px] text-[var(--amber)]">01 / CALC</div>
          <div className="mt-1 font-display text-lg font-semibold">OrbitCalc — 衛星回線計算</div>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            大学衛星・高専・CanSatチームのための無料リンクバジェット計算機。
          </p>
        </Link>

        <Link
          href="/diff"
          className="block rounded-xl border border-[var(--hairline)] bg-[var(--bg-panel)] p-5 transition hover:border-[var(--cyan)]"
        >
          <div className="font-data text-[11px] text-[var(--amber)]">02 / DIFF</div>
          <div className="mt-1 font-display text-lg font-semibold">TerraLens — 衛星ビフォーアフター</div>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            この場所、どう変わった？を30秒で。（W1段階：固定AOIで開発中）
          </p>
        </Link>

        <div className="rounded-xl border border-dashed border-[var(--hairline)] p-5 opacity-50">
          <div className="font-data text-[11px] text-[var(--text-muted)]">03 / NAVI</div>
          <div className="mt-1 font-display text-lg font-semibold">SoraNavi（準備中）</div>
        </div>
      </div>
    </main>
  );
}
