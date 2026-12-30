# 20261230123600. main への push で GitHub Actions がビルドし、wrangler で本番に公開する

Date: 2026-12-30

## Status

Accepted

## Context

アプリはフロントエンドだけで動く静的なサイトで、サーバーの処理やデータベースは無い。ゾーン `napple.xyz` は Cloudflare にある。公開の手順は、忘れたり間違えたりしないよう自動にしたい。戻すときは、前のコミットに戻せばよい。

## Decision

main への push で GitHub Actions が動き、ビルドした成果物を wrangler で Cloudflare Workers の静的アセットとして本番に公開する。

- ワークフローの正本は [.github/workflows/deploy.yml](../../.github/workflows/deploy.yml)、配信の設定の正本は [wrangler.jsonc](../../wrangler.jsonc)。
- 続けて push されたときは、古いデプロイを取り消し、最後のコミットだけを公開する。
- Cloudflare の API トークンとアカウント ID は、GitHub の secrets に置く。

## Alternatives

- **タグや Release の公開で本番に出す**: 公開の時期をマージと分けられるが、手順が増える。確認用の環境が無い今は、分ける利点が小さい。
- **Cloudflare の Git 連携でビルドする**: secrets が要らないが、ビルドの設定がダッシュボードに分かれ、リポジトリの履歴で追えない。
- **GitHub Pages で配信する**: Cloudflare のトークンが要らないが、ドメインと配信の管理が 2 つのサービスに分かれる。
- **手元から `wrangler deploy` する**: 手元の未コミットの変更が本番に出うる。

## Consequences

- マージすれば、数分で本番に反映される。main の先頭と本番の内容が一致する。
- 誤ってマージした変更も、そのまま本番に出る。直すには、取り消しの PR をマージする。
- secrets が無い、または期限が切れていると、デプロイは失敗し、本番は前の内容のまま残る。
- Workers の静的アセットには 1 ファイル 25 MiB の上限があり、CI とデプロイの両方で確かめる。
- 見直しの条件: 利用者が増えて公開の前の確認が要るようになったら、マージと公開を分ける。
