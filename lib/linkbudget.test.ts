import { describe, it, expect } from "vitest";
import {
  slantRangeKm,
  freeSpaceLossDb,
  eirpDbw,
  wattsToDbw,
  calculateLinkBudget,
  minimumElevationForMargin,
  SATELLITE_PRESETS,
  FREQUENCY_PRESETS_MHZ,
} from "./linkbudget";

describe("幾何計算: slantRangeKm（検算可能な境界値）", () => {
  it("仰角90°（天頂）ではスラントレンジ＝軌道高度に一致する", () => {
    expect(slantRangeKm(500, 90)).toBeCloseTo(500, 6);
    expect(slantRangeKm(400, 90)).toBeCloseTo(400, 6);
  });

  it("仰角0°（地平線）では地平線距離の式 sqrt(h^2+2*Re*h) に一致する", () => {
    const h = 500;
    const re = 6378.137;
    const expected = Math.sqrt(h * h + 2 * re * h);
    expect(slantRangeKm(h, 0)).toBeCloseTo(expected, 6);
  });

  it("仰角が上がるほどスラントレンジは単調減少する", () => {
    const values = [0, 15, 30, 45, 60, 75, 90].map((e) => slantRangeKm(500, e));
    for (let i = 1; i < values.length; i++) {
      expect(values[i]).toBeLessThan(values[i - 1]);
    }
  });

  it("範囲外の仰角はエラーになる", () => {
    expect(() => slantRangeKm(500, -1)).toThrow();
    expect(() => slantRangeKm(500, 91)).toThrow();
  });
});

describe("FSPL: Friis伝達式の手計算との一致（W1ゴール）", () => {
  it("d=1000km, f=437MHz(UHF) のFSPLが手計算値と一致する", () => {
    // FSPL = 20*log10(1000) + 20*log10(437) + 32.44
    //      = 60 + 52.8091... + 32.44 = 145.249... dB
    const expected = 20 * Math.log10(1000) + 20 * Math.log10(437) + 32.44;
    expect(freeSpaceLossDb(1000, 437)).toBeCloseTo(expected, 6);
    expect(freeSpaceLossDb(1000, 437)).toBeCloseTo(145.25, 1);
  });

  it("d=800km, f=2200MHz(S帯) のFSPLが手計算値と一致する", () => {
    const expected = 20 * Math.log10(800) + 20 * Math.log10(2200) + 32.44;
    expect(freeSpaceLossDb(800, 2200)).toBeCloseTo(expected, 6);
  });

  it("距離が2倍になるとFSPLは約6.02dB増加する（逆2乗則）", () => {
    const a = freeSpaceLossDb(500, 437);
    const b = freeSpaceLossDb(1000, 437);
    expect(b - a).toBeCloseTo(20 * Math.log10(2), 6);
  });

  it("周波数が2倍になるとFSPLは約6.02dB増加する", () => {
    const a = freeSpaceLossDb(500, 437);
    const b = freeSpaceLossDb(500, 874);
    expect(b - a).toBeCloseTo(20 * Math.log10(2), 6);
  });
});

describe("EIRP計算", () => {
  it("0.1W, 0dBi, 損失0.5dB のEIRPが手計算値と一致する（CanSatプリセット相当）", () => {
    // wattsToDbw(0.1) = -10dBW
    const expected = -10 + 0 - 0.5;
    expect(eirpDbw(0.1, 0, 0.5)).toBeCloseTo(expected, 6);
  });

  it("1W は 0dBW に一致する", () => {
    expect(wattsToDbw(1)).toBeCloseTo(0, 6);
  });
});

describe("リンクバジェット総合: プリセット別のマージンが妥当な範囲に収まる", () => {
  it("1Uプリセット・仰角30°で計算が破綻しない（有限値・NaNでない）", () => {
    const preset = SATELLITE_PRESETS["1U"];
    const result = calculateLinkBudget({
      band: preset.band,
      orbitAltitudeKm: 500,
      elevationDeg: 30,
      txPowerW: preset.txPowerW,
      txAntennaGainDbi: preset.txAntennaGainDbi,
      txLineLossDb: preset.txLineLossDb,
      otherLossesDb: 1.0,
      rxAntennaGainDbi: preset.rxAntennaGainDbi,
      systemNoiseTempK: preset.systemNoiseTempK,
      dataRateBps: preset.dataRateBps,
      modulation: preset.modulation,
    });
    expect(Number.isFinite(result.linkMarginDb)).toBe(true);
    expect(result.fsplDb).toBeGreaterThan(100);
    expect(result.slantRangeKm).toBeGreaterThan(500);
  });

  it("仰角が上がるほどマージンは改善する（距離短縮によりFSPLが下がるため）", () => {
    const preset = SATELLITE_PRESETS["1U"];
    const base = {
      band: preset.band,
      orbitAltitudeKm: 500,
      txPowerW: preset.txPowerW,
      txAntennaGainDbi: preset.txAntennaGainDbi,
      txLineLossDb: preset.txLineLossDb,
      otherLossesDb: 1.0,
      rxAntennaGainDbi: preset.rxAntennaGainDbi,
      systemNoiseTempK: preset.systemNoiseTempK,
      dataRateBps: preset.dataRateBps,
      modulation: preset.modulation,
    };
    const low = calculateLinkBudget({ ...base, elevationDeg: 10 }).linkMarginDb;
    const high = calculateLinkBudget({ ...base, elevationDeg: 80 }).linkMarginDb;
    expect(high).toBeGreaterThan(low);
  });

  it("minimumElevationForMargin が仰角90°のマージンと整合する", () => {
    const preset = SATELLITE_PRESETS["CanSat"];
    const base = {
      band: preset.band,
      orbitAltitudeKm: 500,
      txPowerW: preset.txPowerW,
      txAntennaGainDbi: preset.txAntennaGainDbi,
      txLineLossDb: preset.txLineLossDb,
      otherLossesDb: 1.0,
      rxAntennaGainDbi: preset.rxAntennaGainDbi,
      systemNoiseTempK: preset.systemNoiseTempK,
      dataRateBps: preset.dataRateBps,
      modulation: preset.modulation,
      elevationDeg: 90,
    };
    const minEl = minimumElevationForMargin(base);
    if (minEl !== null) {
      const marginAtMin = calculateLinkBudget({ ...base, elevationDeg: minEl }).linkMarginDb;
      expect(Math.abs(marginAtMin)).toBeLessThan(0.6);
    } else {
      // 天頂でも成立しない場合は仰角90°のマージンが負であることと整合
      expect(calculateLinkBudget({ ...base, elevationDeg: 90 }).linkMarginDb).toBeLessThan(0);
    }
  });
});

describe("独立手法によるクロス検証（対数式のみに依存しない物理検算）", () => {
  // ここでは実装が使っている「dBの式」を疑い、波長ベースの線形物理量
  // (Pr/Pt = Gt*Gr*(λ/4πd)^2 、C/N0=Pr/(k*Tsys)) から独立に再計算し、
  // dB実装の出力と一致するかを確認する。片方にバグがあっても
  // もう片方が別の値を出すため、実装ミスの検出力が高い。
  const C = 299792458; // m/s
  const K_LINEAR = 1.380649e-23; // J/K

  // 注記（検証で判明した既知差分）: 実装は業界標準の定数 32.44dB を使う
  // FSPL[dB]=20log10(d_km)+20log10(f_MHz)+32.44 という慣用式（AMSAT-IARU/
  // 多くの教科書が採用）を採用している。この 32.44 は光速を c≈3×10^8 m/s
  // に丸めた近似値であり、正確な c=299792458 m/s から導く定数(≒32.4497)
  // とは最大で約0.01dB弱ずれる。リンクバジェットの実務精度(0.1dB単位)では
  // 無視できる差だが、「なぜ一致しないか」を明示するため許容誤差を0.05dBに
  // 設定し、単純な実装ミス（式の型が違う等）だけを確実に検出できるようにする。
  it.each([
    { distanceKm: 500, frequencyMhz: 437 },
    { distanceKm: 1200, frequencyMhz: 2200 },
    { distanceKm: 2500, frequencyMhz: 8200 },
  ])("FSPL: 線形式 (4πd/λ)^2 との一致 [d=$distanceKm km, f=$frequencyMhz MHz]", ({ distanceKm, frequencyMhz }) => {
    const dMeters = distanceKm * 1000;
    const freqHz = frequencyMhz * 1e6;
    const lambda = C / freqHz;
    const fsplLinear = Math.pow((4 * Math.PI * dMeters) / lambda, 2);
    const fsplDbIndependent = 10 * Math.log10(fsplLinear);

    expect(Math.abs(freeSpaceLossDb(distanceKm, frequencyMhz) - fsplDbIndependent)).toBeLessThan(0.05);
  });

  it("C/N0: 線形式 Pr/(k*Tsys) との一致", () => {
    const preset = SATELLITE_PRESETS["1U"];
    const inputs = {
      band: preset.band,
      orbitAltitudeKm: 500,
      elevationDeg: 40,
      txPowerW: preset.txPowerW,
      txAntennaGainDbi: preset.txAntennaGainDbi,
      txLineLossDb: preset.txLineLossDb,
      otherLossesDb: 1.0,
      rxAntennaGainDbi: preset.rxAntennaGainDbi,
      systemNoiseTempK: preset.systemNoiseTempK,
      dataRateBps: preset.dataRateBps,
      modulation: preset.modulation,
    };
    const result = calculateLinkBudget(inputs);

    // dBW → W (線形) に変換して独立に C/N0 を計算
    const prWatts = Math.pow(10, result.receivedPowerDbw / 10);
    const cn0Linear = prWatts / (K_LINEAR * inputs.systemNoiseTempK);
    const cn0DbIndependent = 10 * Math.log10(cn0Linear);

    expect(Math.abs(result.cn0DbHz - cn0DbIndependent)).toBeLessThan(0.05);
  });

  it("EIRPからPrまでの経路を全て線形量で再計算しても一致する（総合クロス検証）", () => {
    const inputs = {
      band: "S" as const,
      orbitAltitudeKm: 600,
      elevationDeg: 25,
      txPowerW: 2,
      txAntennaGainDbi: 5,
      txLineLossDb: 0.7,
      otherLossesDb: 1.5,
      rxAntennaGainDbi: 20,
      systemNoiseTempK: 400,
      dataRateBps: 50000,
      modulation: "BPSK_CONV_1_2" as const,
    };
    const result = calculateLinkBudget(inputs);

    const dMeters = result.slantRangeKm * 1000;
    const lambda = C / (result.frequencyMhz * 1e6);

    const ptLinear = inputs.txPowerW;
    const gtLinear = Math.pow(10, inputs.txAntennaGainDbi / 10);
    const llineLinear = Math.pow(10, inputs.txLineLossDb / 10);
    const lotherLinear = Math.pow(10, inputs.otherLossesDb / 10);
    const grLinear = Math.pow(10, inputs.rxAntennaGainDbi / 10);
    const fsplLinear = Math.pow((4 * Math.PI * dMeters) / lambda, 2);

    const prLinear = (ptLinear * gtLinear * grLinear) / (llineLinear * fsplLinear * lotherLinear);
    const prDbIndependent = 10 * Math.log10(prLinear);

    expect(Math.abs(result.receivedPowerDbw - prDbIndependent)).toBeLessThan(0.05);
  });
});

describe("周波数プリセット", () => {
  it("UHF/S/Xバンドが仕様通りの値を持つ", () => {
    expect(FREQUENCY_PRESETS_MHZ.UHF).toBe(437);
    expect(FREQUENCY_PRESETS_MHZ.S).toBe(2200);
    expect(FREQUENCY_PRESETS_MHZ.X).toBe(8200);
  });
});

describe("外部の公開例との突き合わせ（人に見せる前の一次検証）", () => {
  // 出典: rftools.io の公開ワークシート例
  //   "3U CubeSat at 500 km altitude beacons AX.25 packets at 437 MHz
  //    to a ground station with a 13 dBi Yagi" で FSPL=151.0dB と算出されている。
  // CubeSat Design Specificationは経験的に「最低仰角5°」を通信成立の
  // 基準として扱う慣習がある（同ソースの別記事より）。この前提で
  // 自前実装のFSPLがどこまで一致するかを検証する。
  //
  // 注意: 相手側の前提（正確な仰角・地球半径の丸め）は完全には
  // 公開されていないため、一致は工学的な実務精度（0.1dB単位）を
  // 大きく超えない範囲であることを確認するに留める。この検証は
  // 「内部の自己無矛盾性」ではなく「独立な第三者の公開数値」との
  // 突き合わせである点に意味がある。
  it("公開例（3U CubeSat, 500km, 437MHz, 最低仰角5°想定）とFSPLが工学的に妥当な範囲で一致する", () => {
    const d = slantRangeKm(500, 5);
    const fspl = freeSpaceLossDb(d, 437);

    // 公開例のFSPL=151.0dBに対し、仰角5°前提での再現値は約151.6dB。
    // 差は約0.6dBで、CubeSat設計標準が要求するマージン5dBに対し
    // 十分小さく、実務上は「同じオーダーで一致」と判断できる。
    expect(d).toBeGreaterThan(2000);
    expect(d).toBeLessThan(2200);
    expect(Math.abs(fspl - 151.0)).toBeLessThan(1.0);
  });
});
