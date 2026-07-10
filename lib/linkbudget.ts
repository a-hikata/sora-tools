/**
 * lib/linkbudget.ts
 * 衛星回線計算（リンクバジェット）— 純関数のみ、副作用なし
 *
 * 参考文献:
 *  - SMAD (Space Mission Analysis and Design), 3rd ed., Ch.13 Telecom Design
 *  - JAXA JERG-2-420C「一般RF回線設計標準」
 *  - AMSAT-IARU Link Model (Rev 2.5.3, Jan King)
 *
 * 単位系: 角度は度(deg)、距離はkm、周波数はMHz、電力はdBWまたはW、温度はK
 */

// ============================================================
// 定数
// ============================================================

/** 地球半径 (km) — 平均値 */
export const EARTH_RADIUS_KM = 6378.137;

/** ボルツマン定数 (dBW/K/Hz) : 10*log10(1.380649e-23) */
export const BOLTZMANN_DBW = -228.6;

/** 光速 (m/s) */
export const SPEED_OF_LIGHT = 299792458;

// ============================================================
// 型定義
// ============================================================

export type FrequencyBand = "UHF" | "S" | "X";

export const FREQUENCY_PRESETS_MHZ: Record<FrequencyBand, number> = {
  UHF: 437,
  S: 2200,
  X: 8200,
};

export type SatellitePreset = "CanSat" | "1U" | "3U";

/** プリセット別の代表的な機体パラメータ（初期値・微調整可能） */
export interface SatellitePresetParams {
  band: FrequencyBand;
  txPowerW: number;
  txAntennaGainDbi: number;
  txLineLossDb: number;
  rxAntennaGainDbi: number;
  systemNoiseTempK: number;
  dataRateBps: number;
  modulation: ModulationScheme;
}

export const SATELLITE_PRESETS: Record<SatellitePreset, SatellitePresetParams> = {
  CanSat: {
    band: "UHF",
    txPowerW: 0.1,
    txAntennaGainDbi: 0,
    txLineLossDb: 0.5,
    rxAntennaGainDbi: 6,
    systemNoiseTempK: 600,
    dataRateBps: 1200,
    modulation: "BPSK_UNCODED",
  },
  "1U": {
    band: "UHF",
    txPowerW: 0.5,
    txAntennaGainDbi: 0,
    txLineLossDb: 0.8,
    rxAntennaGainDbi: 12,
    systemNoiseTempK: 500,
    dataRateBps: 9600,
    modulation: "BPSK_UNCODED",
  },
  "3U": {
    band: "S",
    txPowerW: 1.0,
    txAntennaGainDbi: 3,
    txLineLossDb: 1.0,
    rxAntennaGainDbi: 18,
    systemNoiseTempK: 450,
    dataRateBps: 100000,
    modulation: "BPSK_CONV_1_2",
  },
};

/** 変調方式ごとの所要Eb/N0代表値（BER=1e-5基準・代表値のみ） */
export type ModulationScheme =
  | "BPSK_UNCODED"
  | "BPSK_CONV_1_2"
  | "QPSK_UNCODED";

export const REQUIRED_EBN0_DB: Record<ModulationScheme, number> = {
  // 理論値(BPSK,BER=1e-5)=9.6dB。実装余裕を見て代表値10.5dBを採用
  BPSK_UNCODED: 10.5,
  // 畳み込み符号(拘束長7,r=1/2)によるコーディングゲイン ≒5.5dB
  BPSK_CONV_1_2: 5.0,
  QPSK_UNCODED: 10.5,
};

export interface LinkBudgetInputs {
  band: FrequencyBand;
  /** カスタム周波数(MHz)。指定時はbandのプリセットより優先 */
  frequencyMhzOverride?: number;
  orbitAltitudeKm: number;
  elevationDeg: number;
  txPowerW: number;
  txAntennaGainDbi: number;
  txLineLossDb: number;
  /** 追加損失: 指向誤差・偏波損失・大気損失などの合計 (dB) */
  otherLossesDb: number;
  rxAntennaGainDbi: number;
  systemNoiseTempK: number;
  dataRateBps: number;
  modulation: ModulationScheme;
}

export interface LinkBudgetResult {
  frequencyMhz: number;
  slantRangeKm: number;
  eirpDbw: number;
  fsplDb: number;
  receivedPowerDbw: number;
  cn0DbHz: number;
  ebn0Db: number;
  requiredEbn0Db: number;
  linkMarginDb: number;
}

// ============================================================
// 幾何計算
// ============================================================

/**
 * 仰角(deg)と軌道高度(km)からスラントレンジ(km)を計算する。
 * 球面地球・円軌道近似。
 *   d = sqrt((Re+h)^2 - (Re*cosε)^2) - Re*sinε
 * ε=90° → d=h、ε=0° → d=sqrt(h^2+2*Re*h)（地平線距離）となることで検算可能。
 */
export function slantRangeKm(altitudeKm: number, elevationDeg: number): number {
  if (altitudeKm <= 0) throw new Error("altitudeKm must be > 0");
  if (elevationDeg < 0 || elevationDeg > 90) {
    throw new Error("elevationDeg must be within [0, 90]");
  }
  const re = EARTH_RADIUS_KM;
  const epsRad = (elevationDeg * Math.PI) / 180;
  const reh = re + altitudeKm;
  const term = reh * reh - Math.pow(re * Math.cos(epsRad), 2);
  return Math.sqrt(term) - re * Math.sin(epsRad);
}

// ============================================================
// RF計算（Friis伝達式ベース）
// ============================================================

/** dBW ⇔ W 変換 */
export function wattsToDbw(watts: number): number {
  return 10 * Math.log10(watts);
}

/**
 * 自由空間損失 (dB) — Friis伝達式より
 *   FSPL[dB] = 20*log10(d_km) + 20*log10(f_MHz) + 32.44
 *
 * 定数32.44は光速 c≈3×10^8 m/s の丸め値から導かれる業界慣用定数
 * （AMSAT-IARUリンクモデル・多くの教科書が採用）。正確なc=299792458 m/sで
 * 導出した場合との差は最大約0.01dB弱で、リンクバジェットの実務精度
 * （0.1dB単位）では無視できる。検証: lib/linkbudget.test.ts の
 * 「独立手法によるクロス検証」参照。
 */
export function freeSpaceLossDb(distanceKm: number, frequencyMhz: number): number {
  if (distanceKm <= 0 || frequencyMhz <= 0) {
    throw new Error("distanceKm and frequencyMhz must be > 0");
  }
  return 20 * Math.log10(distanceKm) + 20 * Math.log10(frequencyMhz) + 32.44;
}

/** EIRP (dBW) = 送信電力(dBW) + 送信アンテナ利得(dBi) - 給電線損失(dB) */
export function eirpDbw(txPowerW: number, txAntennaGainDbi: number, txLineLossDb: number): number {
  return wattsToDbw(txPowerW) + txAntennaGainDbi - txLineLossDb;
}

/**
 * リンクバジェット全体を計算する。
 */
export function calculateLinkBudget(inputs: LinkBudgetInputs): LinkBudgetResult {
  const frequencyMhz = inputs.frequencyMhzOverride ?? FREQUENCY_PRESETS_MHZ[inputs.band];

  const range = slantRangeKm(inputs.orbitAltitudeKm, inputs.elevationDeg);
  const fspl = freeSpaceLossDb(range, frequencyMhz);
  const eirp = eirpDbw(inputs.txPowerW, inputs.txAntennaGainDbi, inputs.txLineLossDb);

  // 受信電力 = EIRP - FSPL - その他損失 + 受信アンテナ利得
  const receivedPowerDbw = eirp - fspl - inputs.otherLossesDb + inputs.rxAntennaGainDbi;

  // C/N0[dB-Hz] = Pr[dBW] - 10log10(k) - 10log10(Tsys)
  //             = Pr[dBW] + 228.6 - 10log10(Tsys)
  const cn0DbHz = receivedPowerDbw - BOLTZMANN_DBW - 10 * Math.log10(inputs.systemNoiseTempK);

  // Eb/N0[dB] = C/N0[dB-Hz] - 10log10(データレート[bps])
  const ebn0Db = cn0DbHz - 10 * Math.log10(inputs.dataRateBps);

  const requiredEbn0Db = REQUIRED_EBN0_DB[inputs.modulation];
  const linkMarginDb = ebn0Db - requiredEbn0Db;

  return {
    frequencyMhz,
    slantRangeKm: range,
    eirpDbw: eirp,
    fsplDb: fspl,
    receivedPowerDbw,
    cn0DbHz,
    ebn0Db,
    requiredEbn0Db,
    linkMarginDb,
  };
}

/**
 * 仰角5°〜90°のマージン曲線を計算する（グラフ表示用）。
 */
export function elevationMarginCurve(
  inputs: LinkBudgetInputs,
  stepDeg = 5
): Array<{ elevationDeg: number; marginDb: number }> {
  const points: Array<{ elevationDeg: number; marginDb: number }> = [];
  for (let e = 5; e <= 90; e += stepDeg) {
    const result = calculateLinkBudget({ ...inputs, elevationDeg: e });
    points.push({ elevationDeg: e, marginDb: result.linkMarginDb });
  }
  return points;
}

/**
 * 通信成立に必要な最低仰角(deg)を二分探索で求める。
 * 5°〜90°の範囲でマージン≥0となる最小の仰角を返す。存在しない場合はnull。
 */
export function minimumElevationForMargin(inputs: LinkBudgetInputs): number | null {
  const marginAt90 = calculateLinkBudget({ ...inputs, elevationDeg: 90 }).linkMarginDb;
  if (marginAt90 < 0) return null; // 天頂でも成立しない

  let lo = 0;
  let hi = 90;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const margin = calculateLinkBudget({ ...inputs, elevationDeg: mid }).linkMarginDb;
    if (margin >= 0) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return Math.round(hi * 10) / 10;
}
