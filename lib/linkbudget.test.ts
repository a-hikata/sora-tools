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

describe("周波数プリセット", () => {
  it("UHF/S/Xバンドが仕様通りの値を持つ", () => {
    expect(FREQUENCY_PRESETS_MHZ.UHF).toBe(437);
    expect(FREQUENCY_PRESETS_MHZ.S).toBe(2200);
    expect(FREQUENCY_PRESETS_MHZ.X).toBe(8200);
  });
});
