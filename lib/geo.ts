/**
 * lib/geo.ts
 * 地理計算ユーティリティ（TerraLens共通）— 純関数のみ
 */

export interface BBox {
  minLon: number;
  minLat: number;
  maxLon: number;
  maxLat: number;
}

/** 地球の平均半径 (m) */
const EARTH_RADIUS_M = 6378137;

/**
 * 中心点(緯度経度)と一辺の距離(m)から、正方形のbboxを計算する。
 * Sentinel Hub Process APIのbboxパラメータ（[minLon,minLat,maxLon,maxLat]）に対応。
 *
 * 緯度方向は球面上の弧長から単純換算、経度方向は緯度によるcos補正を行う
 * （高緯度ほど同じ経度差が短い距離になるため）。TerraLensが扱う数km四方の
 * AOIでは、この近似で十分な精度が出る。
 */
export function bboxFromCenter(
  centerLat: number,
  centerLon: number,
  sideMeters: number
): BBox {
  if (sideMeters <= 0) throw new Error("sideMeters must be > 0");
  if (centerLat < -90 || centerLat > 90) throw new Error("centerLat out of range");
  if (centerLon < -180 || centerLon > 180) throw new Error("centerLon out of range");

  const halfSide = sideMeters / 2;
  const latRad = (centerLat * Math.PI) / 180;

  const deltaLat = (halfSide / EARTH_RADIUS_M) * (180 / Math.PI);
  const deltaLon =
    (halfSide / (EARTH_RADIUS_M * Math.cos(latRad))) * (180 / Math.PI);

  return {
    minLon: centerLon - deltaLon,
    minLat: centerLat - deltaLat,
    maxLon: centerLon + deltaLon,
    maxLat: centerLat + deltaLat,
  };
}

/** bboxの中心点(緯度経度)を返す（逆変換・表示用） */
export function bboxCenter(bbox: BBox): { lat: number; lon: number } {
  return {
    lat: (bbox.minLat + bbox.maxLat) / 2,
    lon: (bbox.minLon + bbox.maxLon) / 2,
  };
}

/** bboxの一辺のおおよその距離(m)を返す（東西方向、緯度補正込み） */
export function bboxWidthMeters(bbox: BBox): number {
  const latRad = ((bbox.minLat + bbox.maxLat) / 2 * Math.PI) / 180;
  const deltaLonRad = ((bbox.maxLon - bbox.minLon) * Math.PI) / 180;
  return deltaLonRad * EARTH_RADIUS_M * Math.cos(latRad);
}

/** ISO日付文字列(YYYY-MM-DD)のバリデーション（軽量） */
export function isValidIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/**
 * 日付を中心に前後±windowDaysの期間を [from, to] のISO日付文字列で返す。
 * 雲量フィルタ付きシーン検索の検索窓に使う。
 */
export function dateWindow(
  centerDate: string,
  windowDays: number
): { from: string; to: string } {
  if (!isValidIsoDate(centerDate)) throw new Error("invalid centerDate");
  const base = new Date(centerDate + "T00:00:00Z");
  const from = new Date(base);
  from.setUTCDate(from.getUTCDate() - windowDays);
  const to = new Date(base);
  to.setUTCDate(to.getUTCDate() + windowDays);
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
}

/**
 * TerraLensの初期デモAOI: 北海道スペースポート（HOSPO・大樹町）。
 * 注意: 座標は公開情報からの近似値（滑走路付近、42.500N/143.442E）。
 * 実運用前に公式発表の正確な施設座標で再確認すること。
 */
export const DEMO_AOI_HOSPO = {
  name: "北海道スペースポート（HOSPO・大樹町）",
  centerLat: 42.5,
  centerLon: 143.4418,
  sideMeters: 4000,
} as const;
