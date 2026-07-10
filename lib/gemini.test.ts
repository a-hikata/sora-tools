import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  buildChangeExplanationRequest,
  extractTextFromResponse,
  generateChangeExplanation,
  GeminiConfigError,
  GeminiApiError,
} from "./gemini";

const sampleInput = {
  beforeImageBase64: "AAAA",
  afterImageBase64: "BBBB",
  beforeDate: "2021-03-05",
  afterDate: "2024-06-07",
  locationLabel: "北海道スペースポート（HOSPO・大樹町）",
};

describe("buildChangeExplanationRequest（純関数）", () => {
  it("Before/Afterの2枚の画像をinline_dataとしてこの順で含める", () => {
    const req = buildChangeExplanationRequest(sampleInput);
    const parts = req.contents[0].parts;
    const imageParts = parts.filter((p): p is { inline_data: { mime_type: string; data: string } } => "inline_data" in p);
    expect(imageParts).toHaveLength(2);
    expect(imageParts[0].inline_data.data).toBe("AAAA");
    expect(imageParts[1].inline_data.data).toBe("BBBB");
    expect(imageParts[0].inline_data.mime_type).toBe("image/png");
  });

  it("system_instructionに断定回避・小さな変化は見えない旨の指示を含む", () => {
    const req = buildChangeExplanationRequest(sampleInput);
    const text = req.system_instruction.parts[0].text;
    expect(text).toContain("とみられる");
    expect(text).toContain("見えません");
  });

  it("ユーザーテキストに場所・日付情報を埋め込む", () => {
    const req = buildChangeExplanationRequest(sampleInput);
    const textParts = req.contents[0].parts.filter(
      (p): p is { text: string } => "text" in p
    );
    const combined = textParts.map((p) => p.text).join(" ");
    expect(combined).toContain("北海道スペースポート");
    expect(combined).toContain("2021-03-05");
    expect(combined).toContain("2024-06-07");
  });
});

describe("extractTextFromResponse（純関数）", () => {
  it("candidates[0].content.partsのtextを連結して返す", () => {
    const response = {
      candidates: [
        {
          content: {
            parts: [
              { text: "南側に大規模な造成地が出現。" },
              { text: "太陽光パネルとみられる構造物も確認できる。" },
            ],
          },
        },
      ],
    };
    expect(extractTextFromResponse(response)).toBe(
      "南側に大規模な造成地が出現。\n太陽光パネルとみられる構造物も確認できる。"
    );
  });

  it("candidatesが無い・不正な形式なら空文字を返す", () => {
    expect(extractTextFromResponse({})).toBe("");
    expect(extractTextFromResponse(null)).toBe("");
  });
});

describe("generateChangeExplanation（fetchモックでの結合フロー検証）", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    Object.assign(process.env, originalEnv);
  });

  it("APIキー未設定なら設定不備エラーを投げる", async () => {
    delete process.env.GEMINI_API_KEY;
    await expect(generateChangeExplanation(sampleInput)).rejects.toBeInstanceOf(
      GeminiConfigError
    );
  });

  it("成功時は生成テキストを返し、APIキーをURLクエリに含める", async () => {
    process.env.GEMINI_API_KEY = "dummy-key";
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: "説明文のテスト。" }] } }],
      }),
    });
    const result = await generateChangeExplanation(sampleInput, mockFetch as unknown as typeof fetch);
    expect(result).toBe("説明文のテスト。");
    const [url] = mockFetch.mock.calls[0];
    expect(url).toContain("generativelanguage.googleapis.com");
    expect(url).toContain("key=dummy-key");
  });

  it("失敗時はGeminiApiErrorを投げる", async () => {
    process.env.GEMINI_API_KEY = "dummy-key";
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      text: async () => "invalid api key",
    });
    await expect(
      generateChangeExplanation(sampleInput, mockFetch as unknown as typeof fetch)
    ).rejects.toBeInstanceOf(GeminiApiError);
  });
});
