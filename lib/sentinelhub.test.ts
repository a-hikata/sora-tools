import { describe, it, expect, beforeEach, vi } from "vitest";
import { bboxFromCenter } from "./geo";
import {
  buildProcessApiRequest,
  buildCatalogSearchRequest,
  getCdseAccessToken,
  __resetTokenCacheForTests,
  CdseConfigError,
  CdseApiError,
} from "./sentinelhub";

const sampleBbox = bboxFromCenter(42.5, 143.4418, 4000);

describe("buildProcessApiRequest（純関数・ネットワーク不要）", () => {
  it("bboxを正しい順序[minLon,minLat,maxLon,maxLat]で埋め込む", () => {
    const req = buildProcessApiRequest({
      bbox: sampleBbox,
      dateFrom: "2026-08-01",
      dateTo: "2026-08-15",
      widthPx: 512,
      heightPx: 512,
    });
    expect(req.input.bounds.bbox).toEqual([
      sampleBbox.minLon,
      sampleBbox.minLat,
      sampleBbox.maxLon,
      sampleBbox.maxLat,
    ]);
  });

  it("時刻をUTC終日レンジ(00:00:00〜23:59:59)に展開する", () => {
    const req = buildProcessApiRequest({
      bbox: sampleBbox,
      dateFrom: "2026-08-01",
      dateTo: "2026-08-15",
      widthPx: 256,
      heightPx: 256,
    });
    const filter = req.input.data[0].dataFilter;
    expect(filter.timeRange.from).toBe("2026-08-01T00:00:00Z");
    expect(filter.timeRange.to).toBe("2026-08-15T23:59:59Z");
  });

  it("雲量フィルタのデフォルトは20%、指定時は上書きされる", () => {
    const reqDefault = buildProcessApiRequest({
      bbox: sampleBbox,
      dateFrom: "2026-08-01",
      dateTo: "2026-08-15",
      widthPx: 256,
      heightPx: 256,
    });
    expect(reqDefault.input.data[0].dataFilter.maxCloudCoverage).toBe(20);

    const reqCustom = buildProcessApiRequest({
      bbox: sampleBbox,
      dateFrom: "2026-08-01",
      dateTo: "2026-08-15",
      widthPx: 256,
      heightPx: 256,
      maxCloudCoverage: 5,
    });
    expect(reqCustom.input.data[0].dataFilter.maxCloudCoverage).toBe(5);
  });

  it("雲量最小のシーンを優先するmosaickingOrder=leastCCが設定される", () => {
    const req = buildProcessApiRequest({
      bbox: sampleBbox,
      dateFrom: "2026-08-01",
      dateTo: "2026-08-15",
      widthPx: 256,
      heightPx: 256,
    });
    expect(req.input.data[0].dataFilter.mosaickingOrder).toBe("leastCC");
  });

  it("出力サイズが不正な場合はエラーになる", () => {
    expect(() =>
      buildProcessApiRequest({
        bbox: sampleBbox,
        dateFrom: "2026-08-01",
        dateTo: "2026-08-15",
        widthPx: 0,
        heightPx: 256,
      })
    ).toThrow();

    expect(() =>
      buildProcessApiRequest({
        bbox: sampleBbox,
        dateFrom: "2026-08-01",
        dateTo: "2026-08-15",
        widthPx: 5000,
        heightPx: 256,
      })
    ).toThrow();
  });

  it("evalscriptにB02/B03/B04（トゥルーカラー3バンド）が含まれる", () => {
    const req = buildProcessApiRequest({
      bbox: sampleBbox,
      dateFrom: "2026-08-01",
      dateTo: "2026-08-15",
      widthPx: 256,
      heightPx: 256,
    });
    expect(req.evalscript).toContain("B02");
    expect(req.evalscript).toContain("B03");
    expect(req.evalscript).toContain("B04");
  });
});

describe("buildCatalogSearchRequest（純関数）", () => {
  it("datetimeを開始/終了のISO区間文字列にまとめる", () => {
    const req = buildCatalogSearchRequest({
      bbox: sampleBbox,
      dateFrom: "2026-08-01",
      dateTo: "2026-08-15",
    });
    expect(req.datetime).toBe("2026-08-01T00:00:00Z/2026-08-15T23:59:59Z");
    expect(req.collections).toEqual(["sentinel-2-l2a"]);
  });

  it("雲量フィルタはCQL2 JSON形式（filter/filter-lang）で組み立てる", () => {
    const req = buildCatalogSearchRequest({
      bbox: sampleBbox,
      dateFrom: "2026-08-01",
      dateTo: "2026-08-15",
      maxCloudCoverage: 15,
    });
    expect(req["filter-lang"]).toBe("cql2-json");
    expect(req.filter).toEqual({
      op: "lt",
      args: [{ property: "eo:cloud_cover" }, 15],
    });
  });
});

describe("getCdseAccessToken（fetchをモックした認証フロー検証）", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.CDSE_CLIENT_ID = "";
    process.env.CDSE_CLIENT_SECRET = "";
    Object.assign(process.env, originalEnv);
    __resetTokenCacheForTests();
  });

  it("環境変数が未設定なら設定不備エラーを投げる（ネットワークを叩く前に気づける）", async () => {
    delete process.env.CDSE_CLIENT_ID;
    delete process.env.CDSE_CLIENT_SECRET;
    await expect(getCdseAccessToken()).rejects.toBeInstanceOf(CdseConfigError);
  });

  it("認証成功時はアクセストークンを返す（fetchはモック）", async () => {
    process.env.CDSE_CLIENT_ID = "dummy-id";
    process.env.CDSE_CLIENT_SECRET = "dummy-secret";

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: "abc123", expires_in: 600 }),
    });

    const token = await getCdseAccessToken(mockFetch as unknown as typeof fetch);
    expect(token).toBe("abc123");
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toContain("identity.dataspace.copernicus.eu");
    expect(options.method).toBe("POST");
  });

  it("認証失敗時はCdseApiErrorを投げる", async () => {
    process.env.CDSE_CLIENT_ID = "dummy-id";
    process.env.CDSE_CLIENT_SECRET = "wrong-secret";

    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      text: async () => "invalid_client",
    });

    await expect(
      getCdseAccessToken(mockFetch as unknown as typeof fetch)
    ).rejects.toBeInstanceOf(CdseApiError);
  });
});
