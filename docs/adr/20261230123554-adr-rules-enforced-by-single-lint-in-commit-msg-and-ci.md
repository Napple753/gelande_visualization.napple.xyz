# 20261230123554. ADR の規則を 1 つの lint に実装し、commit-msg フック・CI・Claude Code のフックで強制する

Date: 2026-12-30

## Status

Accepted

## Context

ADR の規則([ADR 20261230123551](20261230123551-adr-id-utc-timestamp-with-slug.md)・[ADR 20261230123552](20261230123552-adr-one-decision-immutable-whole-supersede.md)・[ADR 20261230123553](20261230123553-adr-content-self-contained-with-alternatives.md))を文章だけで決めても、Claude Code も人も、既存の ADR をつい書き換えたり、書式を外したりする。規則には、機械的に判定できるもの(差分が状態行だけか、ID、書式、置き換えの双方向の一致)と、意味の判断が要るものがある。前者は確実に止められる。

ホスト(macOS)と開発コンテナ(Linux)は、同じ `node_modules` を使う。ネイティブの依存を持つツールは、入れた側の環境でしか動かないことがある。

## Decision

機械的に判定できる規則は、[tools/adr/adr.ts](../../tools/adr/adr.ts) の 1 つの lint に実装し、次の 3 か所で同じ判定を使う。

- **commit-msg フック**([.githooks/commit-msg](../../.githooks/commit-msg)): コミットする内容の全体を検査する。フックは `package.json` の `prepare` が `core.hooksPath` を設定して有効にする。
- **CI**([.github/workflows/adr-lint.yml](../../.github/workflows/adr-lint.yml)): push と PR に含まれるコミットを 1 つずつ検査する。
- **Claude Code の PreToolUse フック**([.claude/hooks/adr-guard.sh](../../.claude/hooks/adr-guard.sh)): 書き込みの時点で止める。止めるのは、コミット済みの ADR の変更と、新規 ADR のファイル名・ID の誤りだけにし、下書きは自由に直せるようにする。

lint は依存パッケージを使わず、Node で TypeScript を直接実行する。一括の改名など、コミット済みの ADR への正当な変更は、コミットメッセージの `ADR-Edit-Allowed: <理由>` で許す。

## Alternatives

- **CLAUDE.md の文章だけで守る**: 確率的にしか守られない。
- **CI だけで検査する**: 違反が push の後に分かり、push 済みのコミットの作り直しになる。
- **commit-msg フックだけで検査する**: `--no-verify` や、フックを入れていない環境を取りこぼす。
- **husky などでフックを入れる**: 依存が増える。フックは 2 つだけで、`core.hooksPath` で足りる。
- **tsx で実行する**: ネイティブの依存(esbuild)を持つので、ホストとコンテナのどちらかで動かなくなりうる。

## Consequences

- 違反は、書き込み・コミット・push のどこかで必ず止まる。
- Claude Code のフックは Bash のコマンドを文字列で判定するので、対象を特定できない書き込みは広めに止める。
- `tools/` の TypeScript は、型を消すだけで動く構文でしか書けない。
- commit-msg フックには、TypeScript を直接実行できる版の Node が要る。
- 意味の判断が要る規則は止められない。[ADR 20261230123555](20261230123555-adr-independent-review-subagent.md) のレビューで補う。
