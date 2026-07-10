/**
 * lib/scenesearch.ts
 * 「雲量20%未満の最寄りシーンを自動選択」（03_spec_terralens.md 機能1）
 */

import type { BBox } from "./geo";
import { searchCatalog, buildCatalogSearchRequest } from "./sentinelhub";

export interface SceneCandidate {
  /** シーンの撮影日 (ISO date, YYYY-MM-DD) */
  date: string;
  /** 雲量 (0-100) */
  cloudCover: number;
}

/**
 * 候補シーンの中から、目標日に最も近いものを選ぶ（純関数）。
 * カタログ検索側で既に雲量フィルタ済みの候補を渡す前提。
 * 同着（日数差が同じ）の場合は雲量が低い方を優先する。
 */
export function pickNearestScene(
  candidates: SceneCandidate[],
  targetDate: string
): SceneCandidate | null {
  if (candidates.length === 0) return null;

  const target = new Date(targetDate + "T00:00:00Z").getTime();

  let best = candidates[0];
  let bestDiff = Math.abs(new Date(best.date + "T00:00:00Z").getTime() - target);

  for (const c of candidates.slice(1)) {
    const diff = Math.abs(new Date(c.date + "T00:00:00Z").getTime() - target);
    if (
      diff < bestDiff ||
      (diff === bestDiff && c.cloudCover < best.cloudCover)
    ) {
      best = c;
      bestDiff = diff;
    }
  }
  return best;
}

/** STAC検索結果(GeoJSON FeatureCollection想定)からSceneCandidate配列を抽出する */
export function extractCandidatesFromStacResponse(stacResponse: unknown): SceneCandidate[] {
  const features = (stacResponse as { features?: unknown[] })?.features ?? [];
  const out: SceneCandidate[] = [];
  for (const f of features) {
    const props = (f as { properties?: Record<string, unknown> })?.properties;
    const datetime = props?.datetime as string | undefined;
    const cloudCover = props?.["eo:cloud_cover"] as number | undefined;
    if (typeof datetime === "string") {
      out.push({
        date: datetime.slice(0, 10),
        cloudCover: typeof cloudCover === "number" ? cloudCover : 0,
      });
    }
  }
  return out;
}

/**
 * bbox・目標日周辺でカタログ検索し、雲量20%未満の中から最寄りシーンを選ぶ。
 * 実際にCDSEへ問い合わせるため、認証情報が必要。
 */
export async function findNearestScene(params: {
  bbox: BBox;
  targetDate: string;
  windowDays: number;
  maxCloudCoverage?: number;
}): Promise<SceneCandidate | null> {
  const { bbox, targetDate, windowDays, maxCloudCoverage = 20 } = params;
  const from = shiftIsoDate(targetDate, -windowDays);
  const to = shiftIsoDate(targetDate, windowDays);

  const response = await searchCatalog({
    bbox,
    dateFrom: from,
    dateTo: to,
    maxCloudCoverage,
    limit: 20,
  });

  const candidates = extractCandidatesFromStacResponse(response);
  return pickNearestScene(candidates, targetDate);
}

function shiftIsoDate(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// buildCatalogSearchRequestを再エクスポート（route.tsからの一貫したimport用）
export { buildCatalogSearchRequest };
