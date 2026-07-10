# sora-tools

個人開発の宇宙系ツール・ポートフォリオ。直列に1本ずつ公開していく方針（詳細は00_portfolio_strategy.md参照）。

- **OrbitCalc**（`/calc`）: 小型衛星チーム向けリンクバジェット計算機。公開済み。
- **TerraLens**（`/diff`）: 衛星ビフォーアフター＋AI変化説明。開発中（W1段階）。
- **SoraNavi**（`/navi`）: 衛星データ選定ナビ。未着手。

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

## CDSE認証情報の取得（TerraLensに必要）

TerraLens（`app/diff`）は Copernicus Data Space Ecosystem (CDSE) の Sentinel Hub API を使います。動かすには自分のアカウントでOAuthクライアントを発行する必要があります。

1. https://dataspace.copernicus.eu/ で無料アカウントを作成
2. ログイン後、右上のアカウントメニューから「Manage your account」→ Sentinel Hub Dashboard を開く
   （直接 https://shapps.dataspace.copernicus.eu/dashboard/ でもOK）
3. ダッシュボードの「User settings」→「OAuth clients」で新規クライアントを作成
4. 発行される **Client ID** と **Client secret** をコピー
5. プロジェクト直下に `.env.local` を作成し、以下を貼り付け：

```
CDSE_CLIENT_ID=（コピーしたClient ID）
CDSE_CLIENT_SECRET=（コピーしたClient secret）
```

6. Vercelにデプロイ済みの場合は、Vercelダッシュボード → Project → Settings → Environment Variables にも同じ2つを追加し、再デプロイする

無料枠は月10,000リクエスト＋10,000PU、分間300（2026-07-10確認。変動歴があるため、本番運用前に公式Quotasページで再確認すること）。

## TerraLens 現状（W1段階）

- `app/diff/page.tsx`：固定AOI（北海道スペースポート）で2時点のトゥルーカラー画像を並べて表示
- `lib/geo.ts`：bbox計算・日付ウィンドウ計算（純関数・テスト済み）
- `lib/sentinelhub.ts`：CDSE OAuth認証＋Process API/Catalog APIリクエスト構築（純粋な構築部分はテスト済み、実際のCDSE呼び出しは要認証情報）
- `app/api/diff/route.ts`：サーバー側で認証情報を扱うAPIルート（クライアントに秘密情報を渡さない設計）

未実装（次のステップ）：
- 地図UI（MapLibre）での任意地点指定
- 雲量フィルタ付き最寄りシーン自動選択（`searchCatalog`は実装済み・page.tsxからは未接続）
- Claude visionによる変化の言語化
- 共有URL＋動的OGP
- レート制限・日次コスト上限

## OrbitCalc 現状（公開済み）

- W1ゴール達成：FSPL・EIRP・スラントレンジが手計算値と一致（`vitest run` で確認可能）
- W2ゴール：UI・仰角マージン曲線・計算過程表示まで実装完了、ビルド成功
- 残タスク：
  1. 技術者1名への公開前レビュー依頼（本ツール最初の成果物）
  2. GitHub公開（MIT）＋ Issue導線のURLを実リポジトリに差し替え
    （現在 `app/calc/page.tsx` のレビュー用リンクは仮のプレースホルダです）
  3. Vercelへのデプロイ、独自ドメイン（sora-tools系サブドメイン）への接続
  4. 能代宇宙イベント2026（8/13–21）開幕前の公開・UNISEC系コミュニティ／Xでの共有
