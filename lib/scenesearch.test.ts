import { describe, it, expect } from "vitest";
import { pickNearestScene, extractCandidatesFromStacResponse } from "./scenesearch";

describe("pickNearestScene", () => {
  it("目標日に最も近い候補を選ぶ", () => {
    const candidates = [
      { date: "2026-08-01", cloudCover: 5 },
      { date: "2026-08-10", cloudCover: 10 },
      { date: "2026-08-13", cloudCover: 15 },
    ];
    const best = pickNearestScene(candidates, "2026-08-12");
    expect(best?.date).toBe("2026-08-13");
  });

  it("日数差が同着の場合は雲量が低い方を優先する", () => {
    const candidates = [
      { date: "2026-08-10", cloudCover: 18 },
      { date: "2026-08-14", cloudCover: 3 },
    ];
    // targetDate=2026-08-12 → 両方とも2日差で同着
    const best = pickNearestScene(candidates, "2026-08-12");
    expect(best?.date).toBe("2026-08-14");
    expect(best?.cloudCover).toBe(3);
  });

  it("候補が空ならnullを返す", () => {
    expect(pickNearestScene([], "2026-08-12")).toBeNull();
  });

  it("候補が1件のみならそれを返す", () => {
    const candidates = [{ date: "2026-01-01", cloudCover: 50 }];
    expect(pickNearestScene(candidates, "2026-08-12")?.date).toBe("2026-01-01");
  });
});

describe("extractCandidatesFromStacResponse", () => {
  it("STAC FeatureCollection形式から日付・雲量を抽出する", () => {
    const stacResponse = {
      features: [
        {
          properties: { datetime: "2026-08-13T01:23:45Z", "eo:cloud_cover": 12.5 },
        },
        {
          properties: { datetime: "2026-08-08T01:20:00Z", "eo:cloud_cover": 3 },
        },
      ],
    };
    const candidates = extractCandidatesFromStacResponse(stacResponse);
    expect(candidates).toHaveLength(2);
    expect(candidates[0]).toEqual({ date: "2026-08-13", cloudCover: 12.5 });
    expect(candidates[1]).toEqual({ date: "2026-08-08", cloudCover: 3 });
  });

  it("featuresが無い・不正な形式の場合は空配列を返す", () => {
    expect(extractCandidatesFromStacResponse({})).toEqual([]);
    expect(extractCandidatesFromStacResponse(null)).toEqual([]);
    expect(extractCandidatesFromStacResponse(undefined)).toEqual([]);
  });

  it("cloud_coverが欠けている場合は0を補う", () => {
    const stacResponse = {
      features: [{ properties: { datetime: "2026-08-13T00:00:00Z" } }],
    };
    expect(extractCandidatesFromStacResponse(stacResponse)[0].cloudCover).toBe(0);
  });
});
