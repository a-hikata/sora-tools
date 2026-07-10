# sora-tools / OrbitCalc

小型衛星チーム（大学衛星・高専・CanSat）のための、日本語・ブラウザ完結のリンクバジェット計算機。

- 全計算はクライアントサイド（サーバー・DBなし、入力データは一切送信されません）
- 計算式は画面下部で全展開表示。参考文献: SMAD, JAXA JERG-2-420C, AMSAT-IARU Link Model
- ライセンス: MIT

## 開発

```bash
npm install
npm run dev       # http://localhost:3000/calc
npx vitest run    # 計算モジュールのテスト（教科書例題・幾何検算との一致確認）
npm run build     # 本番ビルド
```

## 構成

```
app/
  page.tsx     ← ポータルトップ（sora-tools共通基盤の想定）
  calc/
    page.tsx   ← OrbitCalc本体（UI）
lib/
  linkbudget.ts       ← 計算モジュール（純関数・副作用なし）
  linkbudget.test.ts  ← テストケース
```

## 現状（2026-07-10時点でのポートフォリオ内の位置づけ）

- W1ゴール達成：FSPL・EIRP・スラントレンジが手計算値と一致（`vitest run` で確認可能）
- W2ゴール：UI・仰角マージン曲線・計算過程表示まで実装完了、ビルド成功
- 残タスク：
  1. 技術者1名への公開前レビュー依頼（本ツール最初の成果物）
  2. GitHub公開（MIT）＋ Issue導線のURLを実リポジトリに差し替え
    （現在 `app/calc/page.tsx` のレビュー用リンクは仮のプレースホルダです）
  3. Vercelへのデプロイ、独自ドメイン（sora-tools系サブドメイン）への接続
  4. 能代宇宙イベント2026（8/13–21）開幕前の公開・UNISEC系コミュニティ／Xでの共有
