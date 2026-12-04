# kiji

自分専用の静かなテックキャッチアップリーダー（Cloudflare Workers + D1 + Void + Gemini API）。

## 特徴
- **紙とインク調の片手操作 PWA**：オフホワイト背景 (`#F6F5F1`)、スワイプで保存/スキップ、PC では `←` / `→` キー操作に対応
- **3段構えのフルスクリーン Reader**：RSS 全文 → `linkedom` + `@mozilla/readability` 抽出 → 取得不可サイトは要約＋元記事へ自然にフォールバック。英語記事は `EN / JA` 切替でオンデマンド日本語訳（D1 キャッシュ）
- **Gemini 3段階モデル使い分け**：
  1. `gemini-2.5-flash-lite`：候補記事の一次フィルタ・ノイズ除外・タグ付け
  2. `gemini-2.5-flash`：毎朝の日本語要約・選定理由1行・英語記事オンデマンド翻訳
  3. `gemini-2.5-pro`：興味プロファイルの自動更新・オンデマンド深掘り技術メモ生成
- **毎朝自動収集**：Cron Trigger (`0 21 * * *` = JST 06:00) + Profile タブからの手動取得
- **Cloudflare Access 認証保護**：Zero Trust Access + Worker ミドルウェアでの RS256 JWKS 検証

## ローカル開発

```sh
cp env.example .env
nix develop -c pnpm install
nix develop -c pnpm run dev
```

## チェック・テスト

```sh
nix develop -c pnpm run typecheck
nix develop -c pnpm test
nix develop -c pnpm run build
```

## デプロイ

```sh
nix develop -c pnpm exec void deploy --platform cloudflare
nix develop -c pnpm exec void domain add kiji.nngn.dev
./scripts/setup-cloudflare-access.sh
nix develop -c pnpm exec void secret put CF_ACCESS_TEAM_DOMAIN
nix develop -c pnpm exec void secret put CF_ACCESS_AUD
nix develop -c pnpm exec void secret put GEMINI_API_KEY
```
