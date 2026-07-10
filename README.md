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

## AI変化説明のAPIキー取得

TerraLensの「AIによる変化の説明」機能は、デフォルトで **Google Gemini API（無料枠）** を使います。

1. https://aistudio.google.com/apikey でGoogleアカウントにログインし、無料キーを発行（クレジットカード登録不要）
2. `.env.local` に追記：

```
GEMINI_API_KEY=（発行したキー）
```

3. Vercelにも同様に環境変数を追加し、再デプロイする

無料枠の目安（2026-07時点、要最新確認）：1日1,500リクエストまで無料。TerraLensの想定利用規模（月100〜1,000回程度）なら十分収まる。ただし無料枠は入力データがGoogleのモデル改善に使われる場合がある（規約要確認）。

Claude版（`lib/claude.ts`）も同じインターフェースで実装済み。有料でも品質を優先したい場合は `app/api/explain/route.ts` のimport元を `@/lib/claude` に切り替えるだけでよい（その場合は `ANTHROPIC_API_KEY` が別途必要）。

## TerraLens 現状（W2完了）

- `app/diff/page.tsx`：地図UI・雲量フィルタ付き最寄りシーン自動選択・AI変化説明・共有URL、すべて実装済み
- `lib/geo.ts` / `lib/sentinelhub.ts` / `lib/scenesearch.ts` / `lib/gemini.ts`（デフォルト）/ `lib/claude.ts`（代替）：純関数部分はテスト済み
- `app/api/diff/route.ts` / `app/api/scene/route.ts` / `app/api/explain/route.ts`：サーバー側で認証情報を扱うAPIルート
- `components/AoiMap.tsx`：MapLibre + OSMタイルの地点選択マップ

既知の注意点：
- カタログ検索のfilterパラメータはCQL2テキスト文字列形式（例: `"eo:cloud_cover < 20"`）。JSON形式のオブジェクトでは400エラーになる（実機検証済み）
- 共有URLは `?lat=&lon=&before=&after=&loc=` の形式。ページを開くと自動で衛星画像取得が始まる

未実装（次のステップ）：
- 動的OGP画像生成（共有時のプレビューカード）
- レート制限・日次コスト上限（CDSE/Claude両方の費用防衛）
- ウォッチ登録フォーム（機能3.5）

## OrbitCalc 現状（公開済み）

- W1ゴール達成：FSPL・EIRP・スラントレンジが手計算値と一致（`vitest run` で確認可能）
- W2ゴール：UI・仰角マージン曲線・計算過程表示まで実装完了、ビルド成功
- 残タスク：
  1. 技術者1名への公開前レビュー依頼（本ツール最初の成果物）
  2. GitHub公開（MIT）＋ Issue導線のURLを実リポジトリに差し替え
    （現在 `app/calc/page.tsx` のレビュー用リンクは仮のプレースホルダです）
  3. Vercelへのデプロイ、独自ドメイン（sora-tools系サブドメイン）への接続
  4. 能代宇宙イベント2026（8/13–21）開幕前の公開・UNISEC系コミュニティ／Xでの共有
