import { NextRequest, NextResponse } from "next/server";
import { bboxFromCenter } from "@/lib/geo";
import { fetchTrueColorPng, CdseConfigError, CdseApiError } from "@/lib/sentinelhub";

export const runtime = "nodejs";

/**
 * GET /api/diff?lat=..&lon=..&side=4000&date=2026-08-01&windowDays=15&w=768&h=768
 *
 * 指定した中心座標・日付付近の雲量20%未満シーンからトゥルーカラーPNGを1枚返す。
 * 認証情報（CDSE_CLIENT_ID/SECRET）はサーバー側env varのみで扱い、
 * クライアントには一切渡さない。
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);

  const lat = Number(searchParams.get("lat"));
  const lon = Number(searchParams.get("lon"));
  const side = Number(searchParams.get("side") ?? "4000");
  const date = searchParams.get("date");
  const windowDays = Number(searchParams.get("windowDays") ?? "15");
  const width = Number(searchParams.get("w") ?? "768");
  const height = Number(searchParams.get("h") ?? "768");

  if (!date || Number.isNaN(lat) || Number.isNaN(lon)) {
    return NextResponse.json(
      { error: "lat, lon, date は必須パラメータです" },
      { status: 400 }
    );
  }

  const dateFrom = shiftDate(date, -windowDays);
  const dateTo = shiftDate(date, windowDays);

  try {
    const bbox = bboxFromCenter(lat, lon, side);
    const png = await fetchTrueColorPng({
      bbox,
      dateFrom,
      dateTo,
      widthPx: width,
      heightPx: height,
    });

    return new NextResponse(png, {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        // クレジット表記はUI側フッターで常時表示（CDSE利用規約要件）
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch (err) {
    if (err instanceof CdseConfigError) {
      return NextResponse.json({ error: err.message, kind: "config" }, { status: 500 });
    }
    if (err instanceof CdseApiError) {
      return NextResponse.json(
        { error: err.message, kind: "cdse_api", status: err.status },
        { status: 502 }
      );
    }
    return NextResponse.json(
      { error: "予期しないエラーが発生しました", detail: String(err) },
      { status: 500 }
    );
  }
}

function shiftDate(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
