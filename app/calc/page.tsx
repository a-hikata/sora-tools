"use client";

import { useMemo, useState } from "react";
import {
  calculateLinkBudget,
  elevationMarginCurve,
  minimumElevationForMargin,
  SATELLITE_PRESETS,
  FREQUENCY_PRESETS_MHZ,
  REQUIRED_EBN0_DB,
  type FrequencyBand,
  type SatellitePreset,
  type ModulationScheme,
  type LinkBudgetInputs,
} from "@/lib/linkbudget";

// ============================================================
// 表示用ユーティリティ
// ============================================================

function fmt(n: number, digits = 2): string {
  if (!Number.isFinite(n)) return "—";
  return n.toFixed(digits);
}

const BAND_LABEL: Record<FrequencyBand, string> = {
  UHF: "UHF (437 MHz)",
  S: "S帯 (2.2 GHz)",
  X: "X帯 (8.2 GHz)",
};

const MODULATION_LABEL: Record<ModulationScheme, string> = {
  BPSK_UNCODED: "BPSK（非符号化）",
  BPSK_CONV_1_2: "BPSK＋畳み込み符号 r=1/2",
  QPSK_UNCODED: "QPSK（非符号化）",
};

// ============================================================
// 入力欄の共通コンポーネント
// ============================================================

function Field({
  label,
  unit,
  children,
}: {
  label: string;
  unit?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-[13px] text-[var(--text-muted)]">{label}</span>
        {unit && <span className="font-data text-[11px] text-[var(--text-muted)]">{unit}</span>}
      </div>
      {children}
    </label>
  );
}

const inputClass =
  "w-full rounded-md border border-[var(--hairline)] bg-[var(--bg-panel-raised)] px-3 py-2 font-data text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--cyan)] focus:ring-1 focus:ring-[var(--cyan)]";

// ============================================================
// 仰角–マージン曲線（カスタムSVGチャート／外部ライブラリ非依存）
// ============================================================

function ElevationMarginChart({
  points,
  minElevation,
}: {
  points: { elevationDeg: number; marginDb: number }[];
  minElevation: number | null;
}) {
  const width = 560;
  const height = 220;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const xs = points.map((p) => p.elevationDeg);
  const ys = points.map((p) => p.marginDb);
  const xMin = 0;
  const xMax = 90;
  const yMinData = Math.min(0, ...ys);
  const yMaxData = Math.max(0, ...ys);
  const yPad = Math.max(1, (yMaxData - yMinData) * 0.15);
  const yMin = yMinData - yPad;
  const yMax = yMaxData + yPad;

  const xScale = (x: number) => padL + ((x - xMin) / (xMax - xMin)) * plotW;
  const yScale = (y: number) => padT + (1 - (y - yMin) / (yMax - yMin)) * plotH;

  const pathD = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${xScale(p.elevationDeg)} ${yScale(p.marginDb)}`)
    .join(" ");

  const zeroY = yScale(0);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="仰角別リンクマージン曲線">
      {/* ゼロマージン基準線 */}
      <line x1={padL} y1={zeroY} x2={width - padR} y2={zeroY} stroke="var(--hairline)" strokeDasharray="4 3" />
      <text x={width - padR} y={zeroY - 4} textAnchor="end" className="font-data" fill="var(--text-muted)" fontSize="10">
        0 dB（成立境界）
      </text>

      {/* Y軸目盛り */}
      {[yMin, (yMin + yMax) / 2, yMax].map((v, i) => (
        <text key={i} x={padL - 8} y={yScale(v) + 3} textAnchor="end" className="font-data" fill="var(--text-muted)" fontSize="10">
          {fmt(v, 0)}
        </text>
      ))}

      {/* X軸目盛り */}
      {[0, 15, 30, 45, 60, 75, 90].map((v) => (
        <text key={v} x={xScale(v)} y={height - 8} textAnchor="middle" className="font-data" fill="var(--text-muted)" fontSize="10">
          {v}°
        </text>
      ))}

      {/* 最低成立仰角の縦線 */}
      {minElevation !== null && (
        <line
          x1={xScale(minElevation)}
          y1={padT}
          x2={xScale(minElevation)}
          y2={height - padB}
          stroke="var(--amber)"
          strokeWidth={1}
          strokeDasharray="2 2"
        />
      )}

      {/* マージン曲線 */}
      <path d={pathD} fill="none" stroke="var(--cyan)" strokeWidth={2} />
      {points.map((p, i) => (
        <circle key={i} cx={xScale(p.elevationDeg)} cy={yScale(p.marginDb)} r={2.5} fill="var(--cyan)" />
      ))}
    </svg>
  );
}

// ============================================================
// マージン・ゲージ（signature element：計器の針を模したUI）
// ============================================================

function MarginGauge({ marginDb }: { marginDb: number }) {
  const clamped = Math.max(-15, Math.min(15, marginDb));
  const angle = (clamped / 15) * 90; // -90deg 〜 +90deg
  const ok = marginDb >= 0;
  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 200 120" className="w-full max-w-[220px]">
        <path d="M 20 100 A 80 80 0 0 1 180 100" fill="none" stroke="var(--hairline)" strokeWidth={10} />
        <path
          d="M 20 100 A 80 80 0 0 1 100 20"
          fill="none"
          stroke="var(--danger)"
          strokeWidth={10}
          opacity={0.35}
        />
        <path
          d="M 100 20 A 80 80 0 0 1 180 100"
          fill="none"
          stroke="var(--amber)"
          strokeWidth={10}
          opacity={0.35}
        />
        <g transform={`rotate(${angle} 100 100)`}>
          <line x1="100" y1="100" x2="100" y2="30" stroke={ok ? "var(--cyan)" : "var(--danger)"} strokeWidth={3} />
        </g>
        <circle cx="100" cy="100" r="5" fill="var(--text-primary)" />
      </svg>
      <div className={`font-data text-2xl font-bold ${ok ? "text-[var(--cyan)]" : "text-[var(--danger)]"}`}>
        {marginDb >= 0 ? "+" : ""}
        {fmt(marginDb, 2)} dB
      </div>
      <div className="text-[12px] text-[var(--text-muted)]">リンクマージン</div>
    </div>
  );
}

// ============================================================
// メインページ
// ============================================================

export default function OrbitCalcPage() {
  const [preset, setPreset] = useState<SatellitePreset>("1U");
  const p = SATELLITE_PRESETS[preset];

  const [band, setBand] = useState<FrequencyBand>(p.band);
  const [altitudeKm, setAltitudeKm] = useState(500);
  const [elevationDeg, setElevationDeg] = useState(30);
  const [txPowerW, setTxPowerW] = useState(p.txPowerW);
  const [txAntennaGainDbi, setTxAntennaGainDbi] = useState(p.txAntennaGainDbi);
  const [txLineLossDb, setTxLineLossDb] = useState(p.txLineLossDb);
  const [otherLossesDb, setOtherLossesDb] = useState(1.0);
  const [rxAntennaGainDbi, setRxAntennaGainDbi] = useState(p.rxAntennaGainDbi);
  const [systemNoiseTempK, setSystemNoiseTempK] = useState(p.systemNoiseTempK);
  const [dataRateBps, setDataRateBps] = useState(p.dataRateBps);
  const [modulation, setModulation] = useState<ModulationScheme>(p.modulation);
  const [showFormulas, setShowFormulas] = useState(false);

  function applyPreset(next: SatellitePreset) {
    const np = SATELLITE_PRESETS[next];
    setPreset(next);
    setBand(np.band);
    setTxPowerW(np.txPowerW);
    setTxAntennaGainDbi(np.txAntennaGainDbi);
    setTxLineLossDb(np.txLineLossDb);
    setRxAntennaGainDbi(np.rxAntennaGainDbi);
    setSystemNoiseTempK(np.systemNoiseTempK);
    setDataRateBps(np.dataRateBps);
    setModulation(np.modulation);
  }

  const inputs: LinkBudgetInputs = useMemo(
    () => ({
      band,
      orbitAltitudeKm: altitudeKm,
      elevationDeg,
      txPowerW,
      txAntennaGainDbi,
      txLineLossDb,
      otherLossesDb,
      rxAntennaGainDbi,
      systemNoiseTempK,
      dataRateBps,
      modulation,
    }),
    [
      band,
      altitudeKm,
      elevationDeg,
      txPowerW,
      txAntennaGainDbi,
      txLineLossDb,
      otherLossesDb,
      rxAntennaGainDbi,
      systemNoiseTempK,
      dataRateBps,
      modulation,
    ]
  );

  const result = useMemo(() => calculateLinkBudget(inputs), [inputs]);
  const curve = useMemo(() => elevationMarginCurve(inputs), [inputs]);
  const minEl = useMemo(() => minimumElevationForMargin(inputs), [inputs]);

  return (
    <main className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
      {/* ヘッダー */}
      <header className="mb-8 border-b border-[var(--hairline)] pb-6">
        <div className="mb-1 font-data text-[11px] tracking-wider text-[var(--cyan)]">
          SORA-TOOLS / CALC
        </div>
        <h1 className="font-display text-3xl font-bold sm:text-4xl">衛星回線計算</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--text-muted)]">
          OrbitCalc — 小型衛星チームのためのリンクバジェット計算機。全てブラウザ内で計算し、
          サーバーにもクラウドにも送信しません。式は下部で全展開表示します。
        </p>
      </header>

      {/* プリセット選択 */}
      <div className="mb-8 flex flex-wrap gap-2">
        {(Object.keys(SATELLITE_PRESETS) as SatellitePreset[]).map((key) => (
          <button
            key={key}
            onClick={() => applyPreset(key)}
            className={`rounded-full border px-4 py-1.5 text-sm transition ${
              preset === key
                ? "border-[var(--amber)] bg-[var(--amber)]/10 text-[var(--amber)]"
                : "border-[var(--hairline)] text-[var(--text-muted)] hover:border-[var(--cyan)] hover:text-[var(--cyan)]"
            }`}
          >
            {key}プリセット
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.1fr]">
        {/* 左：入力フォーム */}
        <section className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-panel)] p-5">
          <h2 className="mb-4 font-display text-sm font-semibold text-[var(--text-muted)]">
            01 — 入力パラメータ
          </h2>
          <div className="grid grid-cols-2 gap-4">
            <Field label="周波数帯">
              <select
                className={inputClass}
                value={band}
                onChange={(e) => setBand(e.target.value as FrequencyBand)}
              >
                {(Object.keys(FREQUENCY_PRESETS_MHZ) as FrequencyBand[]).map((b) => (
                  <option key={b} value={b}>
                    {BAND_LABEL[b]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="軌道高度" unit="km">
              <input
                type="number"
                className={inputClass}
                value={altitudeKm}
                min={200}
                max={2000}
                onChange={(e) => setAltitudeKm(Number(e.target.value))}
              />
            </Field>

            <div className="col-span-2">
              <Field label={`仰角: ${elevationDeg}°`} unit="deg">
                <input
                  type="range"
                  min={5}
                  max={90}
                  value={elevationDeg}
                  onChange={(e) => setElevationDeg(Number(e.target.value))}
                  className="w-full accent-[var(--cyan)]"
                />
              </Field>
            </div>

            <Field label="送信電力" unit="W">
              <input
                type="number"
                step="0.01"
                className={inputClass}
                value={txPowerW}
                onChange={(e) => setTxPowerW(Number(e.target.value))}
              />
            </Field>
            <Field label="送信アンテナ利得" unit="dBi">
              <input
                type="number"
                step="0.1"
                className={inputClass}
                value={txAntennaGainDbi}
                onChange={(e) => setTxAntennaGainDbi(Number(e.target.value))}
              />
            </Field>

            <Field label="給電線損失" unit="dB">
              <input
                type="number"
                step="0.1"
                className={inputClass}
                value={txLineLossDb}
                onChange={(e) => setTxLineLossDb(Number(e.target.value))}
              />
            </Field>
            <Field label="その他損失（指向・偏波・大気）" unit="dB">
              <input
                type="number"
                step="0.1"
                className={inputClass}
                value={otherLossesDb}
                onChange={(e) => setOtherLossesDb(Number(e.target.value))}
              />
            </Field>

            <Field label="受信アンテナ利得" unit="dBi">
              <input
                type="number"
                step="0.1"
                className={inputClass}
                value={rxAntennaGainDbi}
                onChange={(e) => setRxAntennaGainDbi(Number(e.target.value))}
              />
            </Field>
            <Field label="系雑音温度" unit="K">
              <input
                type="number"
                step="10"
                className={inputClass}
                value={systemNoiseTempK}
                onChange={(e) => setSystemNoiseTempK(Number(e.target.value))}
              />
            </Field>

            <Field label="データレート" unit="bps">
              <input
                type="number"
                step="100"
                className={inputClass}
                value={dataRateBps}
                onChange={(e) => setDataRateBps(Number(e.target.value))}
              />
            </Field>
            <Field label="変調方式">
              <select
                className={inputClass}
                value={modulation}
                onChange={(e) => setModulation(e.target.value as ModulationScheme)}
              >
                {(Object.keys(REQUIRED_EBN0_DB) as ModulationScheme[]).map((m) => (
                  <option key={m} value={m}>
                    {MODULATION_LABEL[m]}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </section>

        {/* 右：結果サマリー */}
        <section className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-panel)] p-5">
          <h2 className="mb-4 font-display text-sm font-semibold text-[var(--text-muted)]">
            02 — 結果
          </h2>

          <div className="mb-6 flex justify-center rounded-lg border border-[var(--hairline)] bg-[var(--bg-panel-raised)] py-4">
            <MarginGauge marginDb={result.linkMarginDb} />
          </div>

          <dl className="mb-6 grid grid-cols-2 gap-x-4 gap-y-3 font-data text-sm">
            <div>
              <dt className="text-[11px] text-[var(--text-muted)]">スラントレンジ</dt>
              <dd>{fmt(result.slantRangeKm, 0)} km</dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--text-muted)]">EIRP</dt>
              <dd>{fmt(result.eirpDbw, 2)} dBW</dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--text-muted)]">自由空間損失 (FSPL)</dt>
              <dd>{fmt(result.fsplDb, 2)} dB</dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--text-muted)]">受信電力</dt>
              <dd>{fmt(result.receivedPowerDbw, 2)} dBW</dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--text-muted)]">C/N0</dt>
              <dd>{fmt(result.cn0DbHz, 2)} dB-Hz</dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--text-muted)]">Eb/N0（実測）</dt>
              <dd>{fmt(result.ebn0Db, 2)} dB</dd>
            </div>
            <div className="col-span-2 border-t border-[var(--hairline)] pt-2">
              <dt className="text-[11px] text-[var(--text-muted)]">
                所要Eb/N0（{MODULATION_LABEL[modulation]}）
              </dt>
              <dd>{fmt(result.requiredEbn0Db, 2)} dB</dd>
            </div>
          </dl>

          <h3 className="mb-2 font-display text-sm font-semibold text-[var(--text-muted)]">
            仰角別リンクマージン
          </h3>
          <ElevationMarginChart points={curve} minElevation={minEl} />
          <p className="mt-2 text-[13px] text-[var(--text-muted)]">
            {minEl !== null
              ? <>最低仰角 <span className="font-data text-[var(--amber)]">{fmt(minEl, 1)}°</span> 以上で通信が成立します。</>
              : "この構成では仰角90°（天頂）でも通信が成立しません。パラメータを見直してください。"}
          </p>
        </section>
      </div>

      {/* 計算過程アコーディオン */}
      <section className="mt-6 rounded-xl border border-[var(--hairline)] bg-[var(--bg-panel)] p-5">
        <button
          onClick={() => setShowFormulas((v) => !v)}
          className="flex w-full items-center justify-between text-left"
        >
          <h2 className="font-display text-sm font-semibold text-[var(--text-muted)]">
            03 — 計算過程を全て表示
          </h2>
          <span className="font-data text-[var(--cyan)]">{showFormulas ? "－" : "＋"}</span>
        </button>

        {showFormulas && (
          <div className="mt-4 space-y-4 font-data text-[13px] leading-relaxed text-[var(--text-primary)]">
            <div>
              <div className="text-[var(--text-muted)]"># スラントレンジ（球面地球・円軌道近似）</div>
              <div>d = √((Re+h)² − (Re·cosε)²) − Re·sinε</div>
              <div className="text-[var(--text-muted)]">
                Re=6378.137km, h={fmt(altitudeKm, 0)}km, ε={elevationDeg}° → d={fmt(result.slantRangeKm, 1)}km
              </div>
            </div>
            <div>
              <div className="text-[var(--text-muted)]"># 自由空間損失（Friis伝達式）</div>
              <div>FSPL[dB] = 20·log₁₀(d_km) + 20·log₁₀(f_MHz) + 32.44</div>
              <div className="text-[var(--text-muted)]">
                d={fmt(result.slantRangeKm, 1)}km, f={result.frequencyMhz}MHz → FSPL={fmt(result.fsplDb, 2)}dB
              </div>
            </div>
            <div>
              <div className="text-[var(--text-muted)]"># EIRP</div>
              <div>EIRP[dBW] = 10·log₁₀(Pt_W) + Gt[dBi] − Lline[dB]</div>
              <div className="text-[var(--text-muted)]">
                Pt={txPowerW}W, Gt={txAntennaGainDbi}dBi, Lline={txLineLossDb}dB → EIRP={fmt(result.eirpDbw, 2)}dBW
              </div>
            </div>
            <div>
              <div className="text-[var(--text-muted)]"># 受信電力</div>
              <div>Pr[dBW] = EIRP − FSPL − Lother + Gr[dBi]</div>
              <div className="text-[var(--text-muted)]">→ Pr={fmt(result.receivedPowerDbw, 2)}dBW</div>
            </div>
            <div>
              <div className="text-[var(--text-muted)]"># C/N0</div>
              <div>C/N0[dB-Hz] = Pr[dBW] − 10·log₁₀(k) − 10·log₁₀(Tsys)　（k=1.380649×10⁻²³ J/K）</div>
              <div className="text-[var(--text-muted)]">
                Tsys={systemNoiseTempK}K → C/N0={fmt(result.cn0DbHz, 2)}dB-Hz
              </div>
            </div>
            <div>
              <div className="text-[var(--text-muted)]"># Eb/N0とリンクマージン</div>
              <div>Eb/N0[dB] = C/N0[dB-Hz] − 10·log₁₀(Rb_bps)</div>
              <div>マージン[dB] = Eb/N0（実測） − Eb/N0（所要）</div>
              <div className="text-[var(--text-muted)]">
                Rb={dataRateBps}bps → Eb/N0={fmt(result.ebn0Db, 2)}dB、マージン={fmt(result.linkMarginDb, 2)}dB
              </div>
            </div>

            <div className="border-t border-[var(--hairline)] pt-4 text-[12px] text-[var(--text-muted)]">
              <div className="mb-2 font-display text-[13px] text-[var(--text-primary)]">参考文献</div>
              <ul className="list-disc space-y-1 pl-5">
                <li>SMAD (Space Mission Analysis and Design), 3rd ed., Ch.13 Telecom Design</li>
                <li>JAXA JERG-2-420C「一般RF回線設計標準」</li>
                <li>AMSAT-IARU Link Model, Rev 2.5.3 (Jan King)</li>
              </ul>
              <div className="mt-4">
                本ツールは教育・初期検討用です。実ミッションのリンク設計には専門家によるレビューを受けてください。
                式の誤りに気づいた方は、
                <a
                  href="https://github.com/"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[var(--cyan)] underline underline-offset-2"
                >
                  GitHub Issue
                </a>
                で教えてください。
              </div>
            </div>
          </div>
        )}
      </section>

      <footer className="mt-10 border-t border-[var(--hairline)] pt-6 text-[12px] text-[var(--text-muted)]">
        OrbitCalc / sora-tools — MIT License. 全計算はブラウザ内で完結し、入力データはどこにも送信されません。
      </footer>
    </main>
  );
}
