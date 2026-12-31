# 20261231085330. 独自ドメイン yukiato.napple.xyz だけで配信し、以前のドメインは使わない

Date: 2026-12-31

## Status

Accepted
Supersedes: [ADR 20261231084200](20261231084200-served-only-on-yukiato-custom-domain.md)

## Context

アプリは `napple.xyz` のサブドメインで公開している。最初はリポジトリの当時の名前をもとに `gelande-visualization.napple.xyz` で配信し、サービス名を YUKIATO に決めた後、[ADR 20261231084200](20261231084200-served-only-on-yukiato-custom-domain.md) で `yukiato.napple.xyz` に変えた。

その ADR は、配信先とともに、リポジトリと Worker の名前を変えないことも決めていた。その後、リポジトリの名前もサービス名に揃えることにした([ADR 20261231085331](20261231085331-repository-named-after-service-worker-name-kept.md))。配信先の決定は変わらないので、名前の決定と分けて、ここに書き直す。

ホスト名を変えると、ブラウザに保存されたデータ(`localStorage`)は引き継がれず、共有された URL も変わる。`yukiato.napple.xyz` に変えたのは、公開から間もなく、検索結果にも載せていなかったので、影響を受ける人が少なかったためである。検索結果への掲載と利用状況の計測は、変更と同時に始めた。

Workers の Custom Domain は、ホスト名ごとに DNS レコードと証明書を自動で用意する。公開の認証局はアンダースコアを含むホスト名の証明書を発行できないので、最初のホスト名では区切りをハイフンにしていた。`yukiato` には区切りが無く、この制約に触れない。

Workers は、設定で止めない限り `workers.dev` のサブドメインでも配信する。同じ内容が複数の URL で開けると、ブラウザに保存したデータが URL ごとに分かれる。

## Decision

アプリは Workers の Custom Domain `yukiato.napple.xyz` だけで配信する。

- 以前の `gelande-visualization.napple.xyz` では配信しない。転送もしない。
- `workers.dev` とプレビュー URL での配信は止める。
- ドメインと配信の設定は、ダッシュボードではなく [wrangler.jsonc](../../wrangler.jsonc) に書く。

## Alternatives

- **`gelande-visualization.napple.xyz` に戻す**: 最初に保存されたデータと共有された URL が、また使える。しかし、サービス名と URL が食い違い、覚えにくい。
- **以前の URL から新しい URL へ転送する**: 共有された URL から開ける。しかし、転送の設定を `wrangler.jsonc` の外で持つか、静的ファイルだけの構成に転送用のコードを足すことになる。利用者がまだ少ないので、見合わない。
- **新旧の両方の URL で配信する**: 以前の URL もそのまま使える。しかし、保存されたデータと計測の数字が URL ごとに分かれ、検索結果にも同じ内容が 2 つ載りうる。
- **`workers.dev` も残す**: Custom Domain に問題があるときの逃げ道になるが、URL が 2 つになる。

## Consequences

- サービス名と URL が揃い、利用者の見る URL は 1 つになる。
- 以前の URL は開けない。以前の URL で保存されたスキー場名・停止時間の指定・表示の設定は引き継がれない。
- 以前の URL からホーム画面に追加したアプリは、更新を受け取れず古い版のまま残る。新しい URL から追加し直す必要がある。
- 以前に保存した HTML は開けるが、ライセンスの表示へのリンクは切れる(本文はファイルの中に入っている)。
- 検索結果への掲載と計測を始めた後なので、次にホスト名を変えるときの影響は、`yukiato.napple.xyz` に変えたときより大きい。
- Custom Domain の設定には、API トークンにゾーンの権限が要る。
