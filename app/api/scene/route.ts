import { NextRequest, NextResponse } from "next/server";
import { bboxFromCenter } from "@/lib/geo";
import { findNearestScene } from "@/lib/scenesearch";
import { CdseConfigError, CdseApiError } from "@/lib/sentinelhub";

export const runtime = "nodejs";

/**
 * GET /api/scene?lat=..&lon=..&side=4000&date=2026-08-01&windowDays=15
 *
 * 指定エリア・目標日周辺で、雲量20%未満の中から最寄りシーンを1件返す。
 * 画像取得(/api/diff)の前段として使い、実際に使われる撮影日をUIに正直に表示するため。
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);

  const lat = Number(searchParams.get("lat"));
  const lon = Number(searchParams.get("lon"));
  const side = Number(searchParams.get("side") ?? "4000");
  const date = searchParams.get("date");
  const windowDays = Number(searchParams.get("windowDays") ?? "20");
  const maxCloudCoverage = Number(searchParams.get("maxCloudCoverage") ?? "20");

  if (!date || Number.isNaN(lat) || Number.isNaN(lon)) {
    return NextResponse.json({ error: "lat, lon, date は必須パラメータです" }, { status: 400 });
  }

  try {
    const bbox = bboxFromCenter(lat, lon, side);
    const scene = await findNearestScene({
      bbox,
      targetDate: date,
      windowDays,
      maxCloudCoverage,
    });

    if (!scene) {
      return NextResponse.json(
        {
          error: `${date}前後±${windowDays}日、雲量${maxCloudCoverage}%未満の条件でシーンが見つかりませんでした。この期間は雲で観測できていない可能性があります。`,
          kind: "no_scene",
        },
        { status: 404 }
      );
    }

    return NextResponse.json({ date: scene.date, cloudCover: scene.cloudCover });
  } catch (err) {
    if (err instanceof CdseConfigError) {
      return NextResponse.json({ error: err.message, kind: "config" }, { status: 500 });
    }
    if (err instanceof CdseApiError) {
      const detail = err.body ? ` 詳細: ${err.body.slice(0, 400)}` : "";
      return NextResponse.json(
        { error: `${err.message}${detail}`, kind: "cdse_api", status: err.status },
        { status: 502 }
      );
    }
    return NextResponse.json(
      { error: "予期しないエラーが発生しました", detail: String(err) },
      { status: 500 }
    );
  }
}
