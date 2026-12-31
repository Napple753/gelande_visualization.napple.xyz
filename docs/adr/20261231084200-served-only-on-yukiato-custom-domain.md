# 20261231084200. 独自ドメイン yukiato.napple.xyz だけで配信する

Date: 2026-12-31

## Status

Superseded by [ADR 20261231085330](20261231085330-served-only-on-yukiato-napple-xyz.md), [ADR 20261231085331](20261231085331-repository-named-after-service-worker-name-kept.md)
Supersedes: [ADR 20261230123601](20261230123601-served-only-on-custom-domain-with-hyphenated-hostname.md)

## Context

アプリは `napple.xyz` のサブドメインで公開している。[ADR 20261230123601](20261230123601-served-only-on-custom-domain-with-hyphenated-hostname.md) では、リポジトリの名前をもとに `gelande-visualization.napple.xyz` だけで配信すると決めた。その後、サービス名を YUKIATO に決め、画面のロゴ・題名・ホーム画面に追加したときの名前をこれに揃えた。利用者の目に触れるもののうち、URL だけが古い名前のまま残っている。

ホスト名を変えると、ブラウザに保存されたデータ(`localStorage`)は引き継がれず、共有された URL も変わる。公開から間もなく、検索結果にも載せていなかった今なら、影響を受ける人は少ない。これから検索結果への掲載と利用状況の計測を始めるので、その後に変えるほど影響が大きくなる。

Workers の Custom Domain は、ホスト名ごとに DNS レコードと証明書を自動で用意する。公開の認証局はアンダースコアを含むホスト名の証明書を発行できないので、以前のホスト名では区切りをハイフンにしていた。`yukiato` には区切りが無く、この制約に触れない。

Workers は、設定で止めない限り `workers.dev` のサブドメインでも配信する。同じ内容が複数の URL で開けると、ブラウザに保存したデータが URL ごとに分かれる。

## Decision

アプリは Workers の Custom Domain `yukiato.napple.xyz` だけで配信する。

- 以前の `gelande-visualization.napple.xyz` での配信はやめる。転送もしない。
- `workers.dev` とプレビュー URL での配信は止める。
- ドメインと配信の設定は、ダッシュボードではなく [wrangler.jsonc](../../wrangler.jsonc) に書く。
- Worker とリポジトリの名前は変えない。利用者の目に触れず、Worker の名前を変えると別の Worker が作られるため。

## Alternatives

- **`gelande-visualization.napple.xyz` のままにする**: 保存されたデータも共有された URL もそのまま使える。しかし、サービス名と URL が食い違い、覚えにくく、後から変えるほど影響が大きくなる。
- **以前の URL から新しい URL へ転送する**: 共有された URL から開ける。しかし、転送の設定を `wrangler.jsonc` の外で持つか、静的ファイルだけの構成に転送用のコードを足すことになる。利用者がまだ少ないので、見合わない。
- **新旧の両方の URL で配信する**: 以前の URL もそのまま使える。しかし、保存されたデータと計測の数字が URL ごとに分かれ、検索結果にも同じ内容が 2 つ載りうる。
- **`workers.dev` も残す**: Custom Domain に問題があるときの逃げ道になるが、URL が 2 つになる。

## Consequences

- サービス名と URL が揃い、利用者の見る URL は 1 つになる。
- 以前の URL は開けなくなる。以前の URL で保存されたスキー場名・停止時間の指定・表示の設定は引き継がれない。
- 以前の URL からホーム画面に追加したアプリは、更新を受け取れず古い版のまま残る。新しい URL から追加し直す必要がある。
- 以前に保存した HTML は開けるが、ライセンスの表示へのリンクは切れる(本文はファイルの中に入っている)。
- リポジトリと Worker の名前は、サービス名と異なる。
- Custom Domain の設定には、API トークンにゾーンの権限が要る。
