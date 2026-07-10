import { NextRequest, NextResponse } from "next/server";
import { generateChangeExplanation, GeminiConfigError, GeminiApiError } from "@/lib/gemini";

export const runtime = "nodejs";

interface ExplainRequestBody {
  beforeImageBase64: string;
  afterImageBase64: string;
  beforeDate: string;
  afterDate: string;
  locationLabel: string;
}

/**
 * POST /api/explain
 * body: { beforeImageBase64, afterImageBase64, beforeDate, afterDate, locationLabel }
 *
 * 2枚の衛星画像（base64 PNG）をGemini API（無料枠）に渡し、変化を1〜3文の
 * 日本語で言語化して返す。GEMINI_API_KEYはサーバー側でのみ扱う。
 *
 * Claude版（lib/claude.ts）も同じインターフェースで実装済み。コストや
 * 品質の比較検証をしたい場合は、このルートのimport元を切り替えるだけでよい。
 */
export async function POST(req: NextRequest) {
  let body: ExplainRequestBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "リクエストボディがJSONとして不正です" }, { status: 400 });
  }

  const { beforeImageBase64, afterImageBase64, beforeDate, afterDate, locationLabel } = body;
  if (!beforeImageBase64 || !afterImageBase64 || !beforeDate || !afterDate) {
    return NextResponse.json(
      { error: "beforeImageBase64, afterImageBase64, beforeDate, afterDate は必須です" },
      { status: 400 }
    );
  }

  try {
    const explanation = await generateChangeExplanation({
      beforeImageBase64,
      afterImageBase64,
      beforeDate,
      afterDate,
      locationLabel: locationLabel ?? "指定エリア",
    });
    return NextResponse.json({ explanation });
  } catch (err) {
    if (err instanceof GeminiConfigError) {
      return NextResponse.json({ error: err.message, kind: "config" }, { status: 500 });
    }
    if (err instanceof GeminiApiError) {
      const detail = err.body ? ` 詳細: ${err.body.slice(0, 400)}` : "";
      return NextResponse.json(
        { error: `${err.message}${detail}`, kind: "gemini_api", status: err.status },
        { status: 502 }
      );
    }
    return NextResponse.json(
      { error: "予期しないエラーが発生しました", detail: String(err) },
      { status: 500 }
    );
  }
}
