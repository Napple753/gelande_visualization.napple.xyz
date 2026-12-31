# 20261230123601. 独自ドメイン gelande-visualization.napple.xyz だけで配信する

Date: 2026-12-30

## Status

Superseded by [ADR 20261231084200](20261231084200-served-only-on-yukiato-custom-domain.md)

## Context

アプリを `napple.xyz` のサブドメインで公開する。当初の候補の名前は `gelande_visualization` だったが、CA/Browser Forum の規則により、公開の認証局は 2019 年以降、アンダースコアを含むホスト名の証明書を発行できない。Workers の Custom Domain は、ホスト名ごとに DNS レコードと証明書を自動で用意するので、アンダースコアを含む名前では証明書の発行に失敗する恐れがある。

Workers は、設定で止めない限り `workers.dev` のサブドメインでも配信する。同じ内容が複数の URL で開けると、ブラウザに保存したデータ(`localStorage`)が URL ごとに分かれる。

## Decision

アプリは Workers の Custom Domain `gelande-visualization.napple.xyz` だけで配信する。

- ホスト名の区切りにはハイフンを使う。
- `workers.dev` とプレビュー URL での配信は止める。
- ドメインと配信の設定は、ダッシュボードではなく [wrangler.jsonc](../../wrangler.jsonc) に書く。

## Alternatives

- **`gelande_visualization.napple.xyz` にする**: ワイルドカード証明書と Workers Route を手で組み合わせれば配信できる可能性があるが、自動の証明書に頼れず、環境によって開けない恐れが残る。
- **`gelande.napple.xyz` にする**: 短いが、リポジトリやアプリの名前との対応が分かりにくい。
- **`workers.dev` も残す**: Custom Domain に問題があるときの逃げ道になるが、URL が 2 つになる。

## Consequences

- 利用者の見る URL は 1 つになる。
- リポジトリの名前(`gelande_visualization.napple.xyz`)とホスト名で、区切りの文字が違う。
- 後からホスト名を変えると、利用者のブラウザに保存されたデータは引き継がれない。
- Custom Domain の設定には、API トークンにゾーンの権限が要る。
