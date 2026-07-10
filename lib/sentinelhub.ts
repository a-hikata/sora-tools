/**
 * lib/sentinelhub.ts
 * Copernicus Data Space Ecosystem (CDSE) / Sentinel Hub 連携モジュール
 *
 * 前提（03_spec_terralens.md より）:
 *  - Sentinel-2 L2A、雲量20%未満の最寄りシーンを自動選択
 *  - 無料枠: 月10,000リクエスト＋10,000PU、分間300（2026-07-10確認済み、要再確認）
 *  - クレジット表記必須: "Contains modified Copernicus Sentinel data [年]"
 *
 * 認証情報は環境変数から取得する（.env.local、Vercelの場合はプロジェクト設定）:
 *   CDSE_CLIENT_ID
 *   CDSE_CLIENT_SECRET
 *
 * 取得手順は README.md の「CDSE認証情報の取得」を参照。
 */

import type { BBox } from "./geo";

const CDSE_TOKEN_URL =
  "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token";
const SENTINEL_HUB_PROCESS_URL = "https://sh.dataspace.copernicus.eu/api/v1/process";
const SENTINEL_HUB_CATALOG_URL =
  "https://sh.dataspace.copernicus.eu/api/v1/catalog/1.0.0/search";

export class CdseConfigError extends Error {}
export class CdseApiError extends Error {
  constructor(message: string, public status: number, public body?: string) {
    super(message);
  }
}

interface TokenCache {
  accessToken: string;
  expiresAt: number; // epoch ms
}

let tokenCache: TokenCache | null = null;

/** テスト専用: モジュール内トークンキャッシュをクリアする */
export function __resetTokenCacheForTests() {
  tokenCache = null;
}

/**
 * OAuth2 Client Credentials フローでアクセストークンを取得する。
 * トークンはプロセス内メモリでキャッシュし、有効期限の60秒前に再取得する。
 */
export async function getCdseAccessToken(fetchImpl: typeof fetch = fetch): Promise<string> {
  const clientId = process.env.CDSE_CLIENT_ID;
  const clientSecret = process.env.CDSE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new CdseConfigError(
      "CDSE_CLIENT_ID / CDSE_CLIENT_SECRET が設定されていません。README.mdの手順でCopernicus Data Space Ecosystemのアカウントを作成し、.env.localに設定してください。"
    );
  }

  const now = Date.now();
  if (tokenCache && tokenCache.expiresAt > now + 60_000) {
    return tokenCache.accessToken;
  }

  const res = await fetchImpl(CDSE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new CdseApiError(
      `CDSE認証に失敗しました（status=${res.status}）。クライアントID/シークレットを確認してください。`,
      res.status,
      body
    );
  }

  const data = (await res.json()) as { access_token: string; expires_in: number };
  tokenCache = {
    accessToken: data.access_token,
    expiresAt: now + data.expires_in * 1000,
  };
  return tokenCache.accessToken;
}

export interface TrueColorRequestParams {
  bbox: BBox;
  dateFrom: string; // ISO date
  dateTo: string; // ISO date
  widthPx: number;
  heightPx: number;
  maxCloudCoverage?: number; // 0-100, デフォルト20
}

/**
 * Sentinel-2 L2A トゥルーカラー画像を返すevalscript。
 * 参考: Sentinel Hub公式サンプル（true_color）を簡略化。
 */
const TRUE_COLOR_EVALSCRIPT = `
//VERSION=3
function setup() {
  return {
    input: ["B02", "B03", "B04", "dataMask"],
    output: { bands: 4 }
  };
}
function evaluatePixel(sample) {
  return [
    2.5 * sample.B04,
    2.5 * sample.B03,
    2.5 * sample.B02,
    sample.dataMask
  ];
}
`.trim();

/**
 * Process APIへ渡すリクエストボディを構築する（純関数・副作用なし）。
 * ネットワークを叩かないためテスト可能。
 */
export function buildProcessApiRequest(params: TrueColorRequestParams) {
  const { bbox, dateFrom, dateTo, widthPx, heightPx, maxCloudCoverage = 20 } = params;

  if (widthPx <= 0 || heightPx <= 0) {
    throw new Error("widthPx and heightPx must be > 0");
  }
  if (widthPx > 2500 || heightPx > 2500) {
    // Sentinel Hub Process APIの1リクエストあたりの上限（PU消費防衛の意味も兼ねる）
    throw new Error("widthPx/heightPx exceeds practical limit (2500px)");
  }

  return {
    input: {
      bounds: {
        bbox: [bbox.minLon, bbox.minLat, bbox.maxLon, bbox.maxLat],
        properties: { crs: "http://www.opengis.net/def/crs/EPSG/0/4326" },
      },
      data: [
        {
          type: "sentinel-2-l2a",
          dataFilter: {
            timeRange: { from: `${dateFrom}T00:00:00Z`, to: `${dateTo}T23:59:59Z` },
            maxCloudCoverage,
            mosaickingOrder: "leastCC", // 雲量最小のシーンを優先
          },
        },
      ],
    },
    output: {
      width: widthPx,
      height: heightPx,
      responses: [{ identifier: "default", format: { type: "image/png" } }],
    },
    evalscript: TRUE_COLOR_EVALSCRIPT,
  };
}

/**
 * 指定bbox・期間でトゥルーカラーPNGを取得する（画像バイナリを返す）。
 * 実際のCDSE呼び出しを行うため、CDSE_CLIENT_ID/SECRET設定済みでないと失敗する。
 */
export async function fetchTrueColorPng(
  params: TrueColorRequestParams,
  fetchImpl: typeof fetch = fetch
): Promise<ArrayBuffer> {
  const token = await getCdseAccessToken(fetchImpl);
  const body = buildProcessApiRequest(params);

  const res = await fetchImpl(SENTINEL_HUB_PROCESS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "image/png",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    throw new CdseApiError(
      `Sentinel Hub Process APIの呼び出しに失敗しました（status=${res.status}）`,
      res.status,
      errBody
    );
  }

  return res.arrayBuffer();
}

/**
 * STACカタログ検索でシーン一覧を取得する（雲量順に並べて、実在シーンの
 * 撮影日を確認する用途）。W1段階では未使用、W2の「最寄りシーン自動選択」で使う。
 */
/**
 * STACカタログ検索でシーン一覧を取得する（雲量順に並べて、実在シーンの
 * 撮影日を確認する用途）。
 *
 * 雲量フィルタはCDSE Catalog APIのFilter Extension（CQL2 JSON）形式を使う。
 * 旧来のSTAC Query Extension形式（{query: {"eo:cloud_cover": {lt: N}}}）は
 * CDSEでは400エラーになるため使わない。
 * 参考: https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Catalog.html
 */
/**
 * STACカタログ検索でシーン一覧を取得する（雲量順に並べて、実在シーンの
 * 撮影日を確認する用途）。
 *
 * 雲量フィルタは Sentinel Hub Catalog API の filter パラメータ（CQL2-textの
 * 文字列）で渡す。当初はCQL2-JSON形式のオブジェクトを試したが、この
 * エンドポイントでは "Cannot parse parameter `filter`" で400エラーになった。
 * 公式サンプル（Catalog API examples）が filter を文字列で渡す例のみを
 * 示しているため、それに合わせている。
 * 参考: https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Catalog/Examples.html
 */
export function buildCatalogSearchRequest(params: {
  bbox: BBox;
  dateFrom: string;
  dateTo: string;
  maxCloudCoverage?: number;
  limit?: number;
}) {
  const { bbox, dateFrom, dateTo, maxCloudCoverage = 20, limit = 10 } = params;
  return {
    bbox: [bbox.minLon, bbox.minLat, bbox.maxLon, bbox.maxLat],
    datetime: `${dateFrom}T00:00:00Z/${dateTo}T23:59:59Z`,
    collections: ["sentinel-2-l2a"],
    limit,
    filter: `eo:cloud_cover < ${maxCloudCoverage}`,
  };
}

export async function searchCatalog(
  params: Parameters<typeof buildCatalogSearchRequest>[0],
  fetchImpl: typeof fetch = fetch
) {
  const token = await getCdseAccessToken(fetchImpl);
  const body = buildCatalogSearchRequest(params);

  const res = await fetchImpl(SENTINEL_HUB_CATALOG_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    throw new CdseApiError(
      `カタログ検索に失敗しました（status=${res.status}）`,
      res.status,
      errBody
    );
  }

  return res.json();
}
