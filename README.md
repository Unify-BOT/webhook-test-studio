# Webhook検証スタジオ

Webhookメッセージの準備、署名照合、受信応答のリハーサルを、ブラウザの中だけで行う日本語の開発ツールです。

**[無料の公開デモを開く](https://unify-bot.github.io/webhook-test-studio/)**

![操作イメージ（画面構成の図）](docs/preview.svg)

## できること

| 機能 | 内容 |
| --- | --- |
| メッセージ作成 | Discord Webhookの本文・送信者・Embed・フィールド・色・画像URL・時刻を編集 |
| 入力検証 | 本文2,000文字、Embed最大10件、合計6,000文字などの形式・上限を検査 |
| JSON入出力 | 読み込み、編集、コピー、保存。メンション通知抑止設定を常に付加 |
| 署名照合 | GitHubのX-Hub-Signature-256、Stripeのv1、汎用HMAC-SHA256をWeb Cryptoで検証 |
| 模擬送信 | 200・204・400・401・429・500、Retry-After。最新12件の匿名的な模擬履歴 |

## 使い方

1. メッセージ作成で架空サンプルを開くか、本文・Embedを入力します。
2. 上部の「編集」「プレビュー」「出力JSON」で移動できます。入力チェックを確認し、エラーがなくなってからJSONを保存します。スマホでも入力途中のまま移動できます。
3. 署名検証では形式を選び、秘密鍵・受信署名・改変前の原文を入力して照合します。原文ファイルならバイト列を維持できます。
4. 模擬送信では想定したHTTP応答を選んで実行します。実サービスには送信しません。

## 対応範囲と安全性

- サーバー、外部ライブラリ、プロキシ、解析サービス、永続ストレージを使用しません。入力・秘密鍵・原文・画像URLは外部へ送信しません。
- URLはHTTPS形式だけを検証し、画像やリンク先を読み込みません。プレビューは独自の参考表示であり、Discordと完全に同じ表示・Markdownの描画ではありません。
- JSONは対応項目を明示して読み込み、未対応の項目はエラーにします。添付、コンポーネント、投票、TTS等は非対応です。入力上限128 KiB。
- 出力に `allowed_mentions: { parse: [], replied_user: false }` を必ず付けます。別のアプリから送る場合はこの設定を保持してください。
- 署名検証は入力した値の照合です。本文の改行や末尾の空白が変わると不一致になります。テキスト欄はブラウザが改行を正規化するため、正確な受信バイト列を使うには原文ファイルを選択してください（最大256 KiB）。
- 秘密鍵は検証開始時に欄から消去します。本番秘密鍵・個人データではなく架空データや専用の開発環境を推奨します。
- Stripeの時刻は既定で±300秒を検査します（未来方向も含む独自の厳格な診断）。過去の基準時刻指定は模擬判定です。GitHub・汎用HMACに再送や時刻の保護機能はありません。
- 実サービスへの送信、実際の認証・CORS・到達性、Webhookの登録・受信は対象外です。模擬応答で外部の成功を保証しません。本番受信実装は公式SDKや再送対策を使用してください。

## ローカル開発

依存ライブラリの追加インストールはありません。Node.js 22以上でテストできます。

```sh
node --test test.mjs
python -m http.server 8000
```

http://localhost:8000/ を開きます。署名検証にはHTTPSまたはlocalhostのWeb Cryptoが必要です。CIではUbuntu 24.04に事前導入されたChromeを使い、追加依存なしの実画面テスト（デスクトップ1,280px・スマートフォン390px/320px）も実行します。

## 参考仕様

- [Discord Webhookリソース](https://docs.discord.com/developers/resources/webhook)
- [Discord メッセージ・Embed制限とメンション設定](https://docs.discord.com/developers/resources/message)
- [GitHub Webhookの署名検証](https://docs.github.com/ja/webhooks/using-webhooks/validating-webhook-deliveries)
- [Stripe公式Node SDKの署名実装](https://github.com/stripe/stripe-node/blob/master/src/Webhooks.ts)

このプロジェクトは各サービスの公式製品ではありません。テストには公開されたGitHub既知ベクトルと架空の値だけを使用しています。

## ライセンス

MIT。詳細は [LICENSE](LICENSE) をご覧ください。
