# 20261231095404. Worker の名前を yukiato にし、以前の Worker は消す

Date: 2026-12-31

## Status

Accepted
Supersedes: [ADR 20261231085331](20261231085331-repository-named-after-service-worker-name-kept.md)

## Context

配信に使う Cloudflare Workers の Worker には、サービス名が決まる前に付けた `gelande-visualization` という名前が付いていた。サービス名を YUKIATO に決め、公開の URL を `yukiato.napple.xyz` に変え([ADR 20261231085330](20261231085330-served-only-on-yukiato-napple-xyz.md))、リポジトリの名前もそれに揃えることにした([ADR 20261231095403](20261231095403-repository-named-after-public-hostname.md))。

[ADR 20261231085331](20261231085331-repository-named-after-service-worker-name-kept.md) では、Worker の名前は公開の URL に現れず、変えるには Worker の作り直しが要ることを理由に、変えないと決めていた。しかし、そのままでは以前の名前が Worker にだけ残り、Cloudflare の管理画面や設定を見たときに、サービスとの対応が分からない。

作り直しの負担は小さい。Worker は静的ファイルを配信するだけで、コードも保存しているデータも持たない。Worker の名前を変えてデプロイすると、別の Worker が作られる。CI では、wrangler は Custom Domain を確認なしで新しい Worker に付け替える。ホスト名は変わらないので、ブラウザに保存されたデータと共有された URL には影響しない。

## Decision

Worker の名前を `yukiato` にし、以前の `gelande-visualization` は消す。

- Worker の名前の正本は [wrangler.jsonc](../../wrangler.jsonc)。
- 以前の Worker は、`yukiato.napple.xyz` が新しい Worker に付け替わり、サイトが開けることを確かめてから消す。

## Alternatives

- **以前の名前のまま使う**: 作業が要らず、付け替えに伴う途切れの恐れも無い。しかし、以前の名前が Worker にだけ残り続ける。
- **`yukiato-napple-xyz` にする**: リポジトリやホスト名に近い形になる。しかし、Worker の名前にドットを使えないので完全には揃わず、ホスト名を変えると食い違う。
- **以前の Worker を残しておく**: 新しい Worker に問題があるとき、ドメインを戻す先になる。しかし、同じ内容は、リポジトリの履歴から新しい Worker にデプロイし直せる。使わない Worker が残ると、どちらが本番か紛らわしい。

## Consequences

- Worker・リポジトリ・公開の URL が、どれもサービス名と対応する。
- ドメインを付け替えるとき、短い間サイトを開けなくなる恐れがある。
- 以前の Worker のデプロイの履歴は、Worker とともに消える。新しい Worker では、付け替えより前の版へ Cloudflare の機能で戻せない。戻すときは、Worker の名前は `yukiato` のまま、アプリの変更を取り消すコミットを main に入れてデプロイする。付け替えより前のコミットをそのままデプロイすると、以前の名前の Worker が作り直される。
- 公開のホスト名を変えても、サービス名が同じなら Worker の名前は変えなくてよい。
- 見直しの条件: サービス名を変えるとき。
