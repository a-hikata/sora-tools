/**
 * lib/gemini.ts
 * Google Gemini API連携 — 2枚の衛星画像から変化を日本語で言語化する（機能2の無料版）
 *
 * 認証: 環境変数 GEMINI_API_KEY が必要（Google AI Studio で無料発行）
 * モデル: gemini-3.1-flash-lite（Google公式モデル一覧でStable・コスト重視枠。
 *   Geminiはモデルの入れ替わりが非常に早く、gemini-2.5-flash / gemini-2.5-flash-lite
 *   はいずれも2026年7月時点で新規ユーザー向けには404エラーとなることを実機確認済み
 *   （一般提供は継続中だが新規APIキーでは使えない模様）。使えなくなったら
 *   https://ai.google.dev/gemini-api/docs/models のStable欄で最新モデルIDを確認すること）
 *
 * 無料枠の注意点: 無料枠で送信したデータはGoogleのモデル改善に使われる場合がある
 * （Google AI利用規約）。個人情報ではなく衛星画像のみを送るため実害は小さいと
 * 判断しているが、利用前に最新の規約を確認すること。
 */

const GEMINI_MODEL = "gemini-3.1-flash-lite";
const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

export class GeminiConfigError extends Error {}
export class GeminiApiError extends Error {
  constructor(message: string, public status: number, public body?: string) {
    super(message);
  }
}

export interface ChangeExplanationInput {
  beforeImageBase64: string;
  afterImageBase64: string;
  beforeDate: string;
  afterDate: string;
  locationLabel: string;
}

const SYSTEM_INSTRUCTION = [
  "あなたは衛星画像を見て土地の変化を説明する専門家です。",
  "2枚のSentinel-2衛星画像（Before/After）を比較し、何が変わったかを日本語で1〜3文にまとめてください。",
  "解像度は10mであり、個人宅の庭や車のような小さなものは見えません。造成・伐採・大規模建設・作付け変化など、大きな変化のみに言及してください。",
  "断定を避け、「〜とみられる」「〜の可能性がある」のような推測トーンで書いてください。",
  "雲が写り込んでいて判断できない場合は、その旨を正直に述べてください。",
  "説明文以外の前置き・後書きは書かないでください。",
].join("\n");

/**
 * Gemini generateContent APIへ渡すリクエストボディを構築する（純関数）。
 * Claude版（lib/claude.ts）と同じ出力規約（断定回避・1〜3文・日本語）を踏襲する。
 */
export function buildChangeExplanationRequest(input: ChangeExplanationInput) {
  const userText = `場所: ${input.locationLabel}\nBefore撮影日: ${input.beforeDate}\nAfter撮影日: ${input.afterDate}\n\nこの2枚の画像を比較して、変化を説明してください。`;

  return {
    system_instruction: {
      parts: [{ text: SYSTEM_INSTRUCTION }],
    },
    contents: [
      {
        role: "user" as const,
        parts: [
          { text: "【Before画像】" },
          { inline_data: { mime_type: "image/png", data: input.beforeImageBase64 } },
          { text: "【After画像】" },
          { inline_data: { mime_type: "image/png", data: input.afterImageBase64 } },
          { text: userText },
        ],
      },
    ],
    generationConfig: {
      maxOutputTokens: 300,
    },
  };
}

/** Gemini APIレスポンスからテキスト本文を抽出する（純関数） */
export function extractTextFromResponse(response: unknown): string {
  const candidates =
    (response as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> })
      ?.candidates ?? [];
  const parts = candidates[0]?.content?.parts ?? [];
  return parts
    .filter((p) => typeof p.text === "string")
    .map((p) => p.text)
    .join("\n")
    .trim();
}

/** 2枚の画像から変化説明を生成する（実際にGemini APIを呼ぶ） */
export async function generateChangeExplanation(
  input: ChangeExplanationInput,
  fetchImpl: typeof fetch = fetch
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new GeminiConfigError(
      "GEMINI_API_KEY が設定されていません。Google AI Studio (https://aistudio.google.com/apikey) で無料キーを発行し、.env.local / Vercelの環境変数に設定してください。"
    );
  }

  const body = buildChangeExplanationRequest(input);
  const url = `${GEMINI_API_BASE}/${GEMINI_MODEL}:generateContent?key=${apiKey}`;

  const res = await fetchImpl(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    throw new GeminiApiError(
      `Gemini APIの呼び出しに失敗しました（status=${res.status}）`,
      res.status,
      errBody
    );
  }

  const json = await res.json();
  return extractTextFromResponse(json);
}
