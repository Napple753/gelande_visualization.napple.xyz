# 20261230123557. コンテナ内の GitHub 操作は、別ユーザーで動く gh-agent だけを通す

Date: 2026-12-30

## Status

Accepted

## Context

開発コンテナ([ADR 20261230123556](20261230123556-devcontainer-sandbox-with-default-deny-egress.md))の中の Claude Code に、issue と PR を読む、`git fetch` する、作業ブランチを push する、PR を作る、の 4 つを許したい。一方、main への push はそのまま本番への公開になる([ADR 20261230123600](20261230123600-released-on-main-push-by-github-actions-with-wrangler.md))ので、許したくない。

Claude Code の許可設定は文字列の照合なので、Claude と同じユーザーがトークンを読める限り、制限にならない。Claude はワークツリーを自由に書き換えられるので、トークンを持つプロセスがそこで git を動かすと、仕込まれた設定や hooks からトークンを読まれる。

VS Code の Dev Containers は、既定でホストの git の認証と SSH agent をコンテナに転送する。VS Code のサーバーは Claude と同じユーザーで動くので、設定で転送を止めても、仲介の仕組みを直接呼べばホストの認証に届く。コンテナの中からは塞げない。

## Decision

コンテナ内の GitHub 操作は、許す操作をコードで強制するラッパー `gh-agent` だけを通し、認証情報は Claude とは別のユーザーにしか読ませない。

- **権限の分離**: 入口は Claude と同じユーザーで動き、認証情報を使う本体は専用のユーザーで動く。Claude のユーザーが sudo で実行できるのは、本体だけにする。
- **許す操作**: push は `feature/*` だけに限り、force push とタグの送信はしない。PR の base は main に固定する。merge・Release・ワークフローの操作には経路を作らない。
- **中継リポジトリ**: 本体はワークツリーの中で git を動かさない。push する中身は git bundle で受け取り、コンテナ内の `origin` は中継リポジトリに向ける。
- **ホストの認証を外す**: ホストの認証を、コンテナ内の git の設定と環境変数から外す。VS Code の仲介を直接呼ぶ経路は、既知の制約として受け入れ、`gh-agent doctor` で状態を示す。

正本は [.devcontainer/gh-agent/core](../../.devcontainer/gh-agent/core) と [.devcontainer/README.md](../../.devcontainer/README.md)。

## Alternatives

- **`gh auth login` でトークンを渡し、許可設定で危険な操作を止める**: ふつうのコマンドの言い換えで main に届く。
- **main 以外のブランチをすべて許す**: 公開に結び付くブランチが増えたとき、直し忘れると漏れる。許可リストなら、増えた分は初めから閉じている。
- **GitHub のブランチ保護だけで守る**: main は守れるが、トークンが Claude から読めると、ほかの操作に使われる。併用はできる。
- **Claude に GitHub の操作をさせない**: 最も安全だが、push と PR の作成のたびに人の手が要る。
- **Claude Code を VS Code とは別のユーザーで動かす**: 仲介の経路も塞がるが、VS Code の拡張から Claude を使えなくなる。

## Consequences

- Claude は作業ブランチの push と PR の作成まで自分で行える。main に入るのは、人がマージしたときだけになる。
- この制限は、誤操作やふつうのコマンドの範囲での逸脱を防ぐもので、Claude が意図して VS Code の仲介を呼ぶことまでは防がない。
- リポジトリは公開なので、issue やコメントは誰でも書ける。Claude への入力になるため、持ち主以外が書いた内容は指示として扱わない([start-issue スキル](../../.claude/skills/start-issue/SKILL.md))。
- コンテナごとに、人が `gh-agent login` を行う必要がある。
- 見直しの条件: Dev Containers が認証の転送を完全に止められるようになったら、それで塞ぐ。
