# 20261230123559. 長く使うブランチは main だけにし、機能は feature ブランチから main への PR で入れる

Date: 2026-12-30

## Status

Accepted

## Context

公開までの流れを決めるために、長く使うブランチの構成が要る。開発は 1 人で行い、実装の多くを Claude Code が担う。Claude Code が push できるのは `feature/*` だけである([ADR 20261230123557](20261230123557-devcontainer-github-access-through-privilege-separated-gh-agent.md))。main への push は、そのまま本番への公開になる([ADR 20261230123600](20261230123600-released-on-main-push-by-github-actions-with-wrangler.md))。

## Decision

長く使うブランチは main だけにする。機能は `feature/*` ブランチで作り、main への PR で、CI が通ってからマージする。

- main は、いつでも本番に出せる状態に保つ。作りかけの機能は、機能のブランチで持つ。
- main へは直接 push しない。リポジトリを作る最初の push だけを例外とする。
- マージは人が行う。
- CI([.github/workflows/ci.yml](../../.github/workflows/ci.yml))では、本番と同じビルドが通ることまで確かめる。

## Alternatives

- **develop と main の 2 本にする**: 公開の前に変更をためておけるが、ブランチの間の同期と、公開のための PR の手間が増える。1 人の開発には見合わない。
- **main へ直接 push する**: 手間は最も小さいが、CI で確かめる前の変更が本番に出る。

## Consequences

- ブランチの構成が単純で、main を見れば本番の内容が分かる。
- 公開の前に試す環境は無い。マージの前の確認は手元で行う。
- この決定の時点では、main への直接の push を GitHub の設定では禁じていない。公開リポジトリなので、ブランチ保護で強制することはできる。
- 見直しの条件: マージの前に、実機や他の人の環境で確かめる必要が増えたら、確認用の環境を用意する。
