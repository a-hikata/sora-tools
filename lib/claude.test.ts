import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  buildChangeExplanationRequest,
  extractTextFromResponse,
  generateChangeExplanation,
  ClaudeConfigError,
  ClaudeApiError,
} from "./claude";

const sampleInput = {
  beforeImageBase64: "AAAA",
  afterImageBase64: "BBBB",
  beforeDate: "2021-03-05",
  afterDate: "2024-06-07",
  locationLabel: "北海道スペースポート（HOSPO・大樹町）",
};

describe("buildChangeExplanationRequest（純関数）", () => {
  it("Before/Afterの2枚の画像をこの順でcontentに含める", () => {
    const req = buildChangeExplanationRequest(sampleInput);
    const content = req.messages[0].content;
    const imageBlocks = content.filter((b) => b.type === "image");
    expect(imageBlocks).toHaveLength(2);
    expect(imageBlocks[0].source.data).toBe("AAAA");
    expect(imageBlocks[1].source.data).toBe("BBBB");
  });

  it("システムプロンプトに断定回避・小さな変化は見えない旨の指示を含む", () => {
    const req = buildChangeExplanationRequest(sampleInput);
    expect(req.system).toContain("とみられる");
    expect(req.system).toContain("見えません");
  });

  it("ユーザーテキストに場所・日付情報を埋め込む", () => {
    const req = buildChangeExplanationRequest(sampleInput);
    const textBlocks = req.messages[0].content.filter((b) => b.type === "text");
    const combined = textBlocks.map((b) => b.text).join(" ");
    expect(combined).toContain("北海道スペースポート");
    expect(combined).toContain("2021-03-05");
    expect(combined).toContain("2024-06-07");
  });

  it("コスト重視の軽量モデルを指定する", () => {
    const req = buildChangeExplanationRequest(sampleInput);
    expect(req.model).toBe("claude-haiku-4-5-20251001");
  });
});

describe("extractTextFromResponse（純関数）", () => {
  it("text型ブロックのみを連結して返す", () => {
    const response = {
      content: [
        { type: "text", text: "南側に大規模な造成地が出現。" },
        { type: "text", text: "太陽光パネルとみられる構造物も確認できる。" },
      ],
    };
    expect(extractTextFromResponse(response)).toBe(
      "南側に大規模な造成地が出現。\n太陽光パネルとみられる構造物も確認できる。"
    );
  });

  it("contentが無い・不正な形式なら空文字を返す", () => {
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
    delete process.env.ANTHROPIC_API_KEY;
    await expect(generateChangeExplanation(sampleInput)).rejects.toBeInstanceOf(
      ClaudeConfigError
    );
  });

  it("成功時は生成テキストを返す", async () => {
    process.env.ANTHROPIC_API_KEY = "dummy-key";
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ content: [{ type: "text", text: "説明文のテスト。" }] }),
    });
    const result = await generateChangeExplanation(sampleInput, mockFetch as unknown as typeof fetch);
    expect(result).toBe("説明文のテスト。");
    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect(options.headers["x-api-key"]).toBe("dummy-key");
  });

  it("失敗時はClaudeApiErrorを投げる", async () => {
    process.env.ANTHROPIC_API_KEY = "dummy-key";
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      text: async () => "invalid api key",
    });
    await expect(
      generateChangeExplanation(sampleInput, mockFetch as unknown as typeof fetch)
    ).rejects.toBeInstanceOf(ClaudeApiError);
  });
});
