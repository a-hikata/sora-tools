/**
 * lib/claude.ts
 * Claude API連携 — 2枚の衛星画像から変化を日本語で言語化する（機能2）
 *
 * 認証: 環境変数 ANTHROPIC_API_KEY が必要（Anthropic Consoleで発行）
 * モデル: claude-haiku-4-5-20251001（コスト重視。1回の説明生成は数円程度）
 */

const ANTHROPIC_API_URL = "https://api.anthropic.com/v1/messages";
const MODEL = "claude-haiku-4-5-20251001";

export class ClaudeConfigError extends Error {}
export class ClaudeApiError extends Error {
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

/**
 * Anthropic Messages APIへ渡すリクエストボディを構築する（純関数）。
 * 出力規約: 断定を避けるトーン（「〜とみられる」）、1〜3文、日本語のみ。
 */
export function buildChangeExplanationRequest(input: ChangeExplanationInput) {
  const systemPrompt = [
    "あなたは衛星画像を見て土地の変化を説明する専門家です。",
    "2枚のSentinel-2衛星画像（Before/After）を比較し、何が変わったかを日本語で1〜3文にまとめてください。",
    "解像度は10mであり、個人宅の庭や車のような小さなものは見えません。造成・伐採・大規模建設・作付け変化など、大きな変化のみに言及してください。",
    "断定を避け、「〜とみられる」「〜の可能性がある」のような推測トーンで書いてください。",
    "雲が写り込んでいて判断できない場合は、その旨を正直に述べてください。",
    "説明文以外の前置き・後書きは書かないでください。",
  ].join("\n");

  const userText = `場所: ${input.locationLabel}\nBefore撮影日: ${input.beforeDate}\nAfter撮影日: ${input.afterDate}\n\nこの2枚の画像を比較して、変化を説明してください。`;

  return {
    model: MODEL,
    max_tokens: 300,
    system: systemPrompt,
    messages: [
      {
        role: "user" as const,
        content: [
          { type: "text" as const, text: "【Before画像】" },
          {
            type: "image" as const,
            source: { type: "base64" as const, media_type: "image/png" as const, data: input.beforeImageBase64 },
          },
          { type: "text" as const, text: "【After画像】" },
          {
            type: "image" as const,
            source: { type: "base64" as const, media_type: "image/png" as const, data: input.afterImageBase64 },
          },
          { type: "text" as const, text: userText },
        ],
      },
    ],
  };
}

/** Anthropic APIレスポンスからテキスト本文を抽出する（純関数） */
export function extractTextFromResponse(response: unknown): string {
  const content = (response as { content?: Array<{ type: string; text?: string }> })?.content ?? [];
  return content
    .filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text)
    .join("\n")
    .trim();
}

/** 2枚の画像から変化説明を生成する（実際にAnthropic APIを呼ぶ） */
export async function generateChangeExplanation(
  input: ChangeExplanationInput,
  fetchImpl: typeof fetch = fetch
): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new ClaudeConfigError(
      "ANTHROPIC_API_KEY が設定されていません。Anthropic Consoleでキーを発行し、.env.local / Vercelの環境変数に設定してください。"
    );
  }

  const body = buildChangeExplanationRequest(input);

  const res = await fetchImpl(ANTHROPIC_API_URL, {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    throw new ClaudeApiError(
      `Claude APIの呼び出しに失敗しました（status=${res.status}）`,
      res.status,
      errBody
    );
  }

  const json = await res.json();
  return extractTextFromResponse(json);
}
