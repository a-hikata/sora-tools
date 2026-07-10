import { describe, it, expect } from "vitest";
import {
  bboxFromCenter,
  bboxCenter,
  bboxWidthMeters,
  isValidIsoDate,
  dateWindow,
  DEMO_AOI_HOSPO,
} from "./geo";

describe("bboxFromCenter", () => {
  it("赤道上では緯度・経度方向のdeltaがほぼ等しい（cos(0)=1のため）", () => {
    const bbox = bboxFromCenter(0, 0, 2000);
    const deltaLat = bbox.maxLat - bbox.minLat;
    const deltaLon = bbox.maxLon - bbox.minLon;
    expect(deltaLat).toBeCloseTo(deltaLon, 6);
  });

  it("高緯度では経度方向のdeltaが緯度方向より大きくなる（cos補正）", () => {
    const bbox = bboxFromCenter(60, 0, 2000);
    const deltaLat = bbox.maxLat - bbox.minLat;
    const deltaLon = bbox.maxLon - bbox.minLon;
    expect(deltaLon).toBeGreaterThan(deltaLat);
    // cos(60°)=0.5 なので、経度方向のdeltaは緯度方向の約1/cos(60°)=2倍
    expect(deltaLon / deltaLat).toBeCloseTo(1 / Math.cos((60 * Math.PI) / 180), 2);
  });

  it("中心点はbboxCenterで復元できる", () => {
    const bbox = bboxFromCenter(42.5, 143.44, 3000);
    const center = bboxCenter(bbox);
    expect(center.lat).toBeCloseTo(42.5, 6);
    expect(center.lon).toBeCloseTo(143.44, 6);
  });

  it("bboxWidthMetersは指定したsideMetersに近い値を返す（往復検算）", () => {
    const sideMeters = 4000;
    const bbox = bboxFromCenter(42.5, 143.44, sideMeters);
    const width = bboxWidthMeters(bbox);
    // 中心緯度と端の緯度でcos補正がわずかに変わるため、誤差1%程度は許容
    expect(Math.abs(width - sideMeters) / sideMeters).toBeLessThan(0.01);
  });

  it("範囲外の入力はエラーになる", () => {
    expect(() => bboxFromCenter(91, 0, 1000)).toThrow();
    expect(() => bboxFromCenter(0, 181, 1000)).toThrow();
    expect(() => bboxFromCenter(0, 0, 0)).toThrow();
  });
});

describe("日付ユーティリティ", () => {
  it("isValidIsoDateは正しい日付形式のみ受理する", () => {
    expect(isValidIsoDate("2026-08-13")).toBe(true);
    expect(isValidIsoDate("2026-13-01")).toBe(false); // 月が範囲外
    expect(isValidIsoDate("2026-02-30")).toBe(false); // 存在しない日
    expect(isValidIsoDate("20260813")).toBe(false); // 形式違い
  });

  it("dateWindowは中心日から前後windowDays日の範囲を返す", () => {
    const { from, to } = dateWindow("2026-08-13", 7);
    expect(from).toBe("2026-08-06");
    expect(to).toBe("2026-08-20");
  });

  it("dateWindowは月またぎでも正しく計算する", () => {
    const { from, to } = dateWindow("2026-08-02", 5);
    expect(from).toBe("2026-07-28");
    expect(to).toBe("2026-08-07");
  });

  it("不正な中心日はエラーになる", () => {
    expect(() => dateWindow("invalid", 5)).toThrow();
  });
});

describe("初期デモAOI(HOSPO)", () => {
  it("座標が北海道大樹町周辺の妥当な範囲にある", () => {
    expect(DEMO_AOI_HOSPO.centerLat).toBeGreaterThan(42);
    expect(DEMO_AOI_HOSPO.centerLat).toBeLessThan(43);
    expect(DEMO_AOI_HOSPO.centerLon).toBeGreaterThan(143);
    expect(DEMO_AOI_HOSPO.centerLon).toBeLessThan(144);
  });

  it("このAOIのbboxが計算エラーなく求まる", () => {
    const bbox = bboxFromCenter(
      DEMO_AOI_HOSPO.centerLat,
      DEMO_AOI_HOSPO.centerLon,
      DEMO_AOI_HOSPO.sideMeters
    );
    expect(bbox.maxLon).toBeGreaterThan(bbox.minLon);
    expect(bbox.maxLat).toBeGreaterThan(bbox.minLat);
  });
});
