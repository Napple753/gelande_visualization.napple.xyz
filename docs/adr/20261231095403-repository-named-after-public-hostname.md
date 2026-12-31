# 20261231095403. リポジトリの名前を公開のホスト名に揃える

Date: 2026-12-31

## Status

Accepted
Supersedes: [ADR 20261231085331](20261231085331-repository-named-after-service-worker-name-kept.md)

## Context

リポジトリは、サービス名が決まる前に付けた `gelande_visualization.napple.xyz` という名前だった。サービス名を YUKIATO に決め、公開の URL も `yukiato.napple.xyz` に変えた([ADR 20261231085330](20261231085330-served-only-on-yukiato-napple-xyz.md))。

リポジトリは公開していて、アプリの画面からもリンクしている。以前の名前のままでは、開いた人にサービスとの対応が分からない。同じ開発者の姉妹サイトのリポジトリは、公開のホスト名をそのまま名前にしている([map.napple.xyz](https://github.com/Napple753/map.napple.xyz))。

GitHub は、リポジトリの名前を変えると、以前の URL への閲覧と git の操作を新しい名前へ転送する。一方、開発コンテナの中で GitHub の操作を受け持つ gh-agent は、扱うリポジトリをこの 1 つに限るため、名前をプログラムに書き込んでいる([ADR 20261230123557](20261230123557-devcontainer-github-access-through-privilege-separated-gh-agent.md))。

[ADR 20261231085331](20261231085331-repository-named-after-service-worker-name-kept.md) は、リポジトリの名前を揃えることと、配信に使う Worker の名前を変えないことを、1 つにまとめて決めていた。その後、Worker の名前も変えることにした([ADR 20261231095404](20261231095404-worker-named-yukiato-old-worker-deleted.md))。リポジトリの名前の決定は変わらないので、Worker の名前の決定と分けて、ここに書き直す。

## Decision

GitHub のリポジトリの名前を、公開のホスト名と同じ `yukiato.napple.xyz` にする。

- リポジトリの名前を書いている所(アプリの画面のリンク、開発コンテナと gh-agent の設定)は、転送に頼らず新しい名前に直す。
- 手元の clone を置くフォルダの名前は、この決定の対象にしない。

## Alternatives

- **リポジトリの名前を変えない**: 開発コンテナの作り直しも要らない。しかし、公開している名前がサービス名と食い違ったまま残る。
- **`yukiato` にする**: 短く、ホスト名が変わっても影響を受けない。しかし、姉妹サイトのリポジトリと付け方が揃わない。

## Consequences

- リポジトリ・公開の URL・サービス名が対応し、姉妹サイトとも付け方が揃う。
- 名前を変えた後は、clone の origin の URL を直し、開発コンテナを作り直すまで、コンテナの中の gh-agent を使えなくなる恐れがある。
- 以前の名前で別のリポジトリを作ると、GitHub の転送が効かなくなる。以前の名前は使わない。
- 以前に保存した HTML にあるリポジトリへのリンクは、GitHub の転送で開ける。
- 見直しの条件: 公開のホスト名を変えるときは、リポジトリの名前も見直す。
