# 20261231085331. リポジトリの名前を公開のホスト名に揃え、Worker の名前は変えない

Date: 2026-12-31

## Status

Superseded by [ADR 20261231095403](20261231095403-repository-named-after-public-hostname.md), [ADR 20261231095404](20261231095404-worker-named-yukiato-old-worker-deleted.md)
Supersedes: [ADR 20261231084200](20261231084200-served-only-on-yukiato-custom-domain.md)

## Context

リポジトリは、サービス名が決まる前に付けた `gelande_visualization.napple.xyz` という名前だった。サービス名を YUKIATO に決め、公開の URL も `yukiato.napple.xyz` に変えた([ADR 20261231085330](20261231085330-served-only-on-yukiato-napple-xyz.md))。

[ADR 20261231084200](20261231084200-served-only-on-yukiato-custom-domain.md) では、利用者の目に触れないことを理由に、リポジトリの名前を変えないと決めていた。しかし、リポジトリは公開していて、アプリの画面からもリンクしている。以前の名前のままでは、開いた人にサービスとの対応が分からない。同じ開発者の姉妹サイトのリポジトリは、公開のホスト名をそのまま名前にしている([map.napple.xyz](https://github.com/Napple753/map.napple.xyz))。

GitHub は、リポジトリの名前を変えると、以前の URL への閲覧と git の操作を新しい名前へ転送する。一方、開発コンテナの中で GitHub の操作を受け持つ gh-agent は、扱うリポジトリをこの 1 つに限るため、名前をプログラムに書き込んでいる([ADR 20261230123557](20261230123557-devcontainer-github-access-through-privilege-separated-gh-agent.md))。

配信に使う Cloudflare Workers の Worker にも、以前の名前が付いている。Worker の名前は公開の URL には現れない。

## Decision

GitHub のリポジトリの名前を、公開のホスト名と同じ `yukiato.napple.xyz` にする。Worker の名前は変えない。

- リポジトリの名前を書いている所(アプリの画面のリンク、開発コンテナと gh-agent の設定)は、転送に頼らず新しい名前に直す。
- Worker の名前の正本は [wrangler.jsonc](../../wrangler.jsonc)。変えると、名前が変わるのではなく別の Worker が作られるので、以前の名前のまま使う。
- 手元の clone を置くフォルダの名前は、この決定の対象にしない。

## Alternatives

- **リポジトリの名前を変えない**: 開発コンテナの作り直しも要らない。しかし、公開している名前がサービス名と食い違ったまま残る。
- **`yukiato` にする**: 短く、ホスト名が変わっても影響を受けない。しかし、姉妹サイトのリポジトリと付け方が揃わない。
- **Worker の名前も揃える**: 名前がすべて揃う。しかし、新しい Worker を作ってドメインを付け替え、以前の Worker を消す作業が要る。公開の URL には現れないので、見合わない。

## Consequences

- リポジトリ・公開の URL・サービス名が対応し、姉妹サイトとも付け方が揃う。
- 名前を変えた後は、clone の origin の URL を直し、開発コンテナを作り直すまで、コンテナの中の gh-agent を使えなくなる恐れがある。
- 以前の名前で別のリポジトリを作ると、GitHub の転送が効かなくなる。以前の名前は使わない。
- 以前に保存した HTML にあるリポジトリへのリンクは、GitHub の転送で開ける。
- Worker の名前だけは、以前の名前のまま残る。
- 見直しの条件: 公開のホスト名を変えるときは、リポジトリの名前も見直す。
