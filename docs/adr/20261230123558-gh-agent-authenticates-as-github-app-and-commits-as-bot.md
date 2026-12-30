# 20261230123558. gh-agent は GitHub App として接続し、Claude のコミットも App の bot の名前にする

Date: 2026-12-30

## Status

Accepted

## Context

gh-agent([ADR 20261230123557](20261230123557-devcontainer-github-access-through-privilege-separated-gh-agent.md))には、GitHub の認証情報が要る。本体に穴があれば漏れうるので、漏れたときにできることと期間を、認証情報の側でも限っておきたい。また、Claude の操作と人の操作を GitHub の上で区別したい。人の Personal Access Token を使うと、操作の主体が人になり、人は Claude の PR を approve できない。

GitHub App のインストールトークンは 1 時間で切れ、発行のときにリポジトリと権限を絞れる。操作の主体は App の bot になる。ただし、コミットの作者は、push した主体ではなく、コミットを作ったときの git の設定で決まる。

## Decision

gh-agent は GitHub App のインストールトークンで GitHub に接続し、コンテナ内の Claude Code が作るコミットの author と committer も App の bot にする。

- App はこのリポジトリだけにインストールする。権限は Contents と Pull requests の読み書き、Issues と Actions の読み取りに限り、Workflows は付けない。トークンの発行でも同じ範囲に絞る。
- 秘密鍵は人が `gh-agent login` に貼り付けて渡し、90 日ごとに入れ替える。
- bot の名前は、Claude Code の管理設定の環境変数を通して git に渡す。人が VS Code やターミナルで作るコミットには効かせない。

手順の正本は [.devcontainer/README.md](../../.devcontainer/README.md)、権限の正本は [.devcontainer/gh-agent/core](../../.devcontainer/gh-agent/core)。

## Alternatives

- **Fine-grained PAT**: 準備は簡単だが、操作の主体が人になり、期限も長い。
- **Claude 専用の GitHub アカウント**: 主体は区別できるが、アカウントを 1 つ余分に管理することになる。
- **Deploy key**: issue と PR の API を使えない。
- **コミットの作者は人のままにする**: コミットの単位では、Claude の変更かどうかが分からない。
- **コンテナ全体の git の設定で bot にする**: 人がコンテナの中で作るコミットまで bot の名前になる。

## Consequences

- Claude の push・PR・コミットを、人のものと区別できる。人は Claude の PR を approve できる。
- Workflows の権限が無いので、`.github/workflows` を変える変更は、Claude がコンテナから push できない。人が push する。
- トークンだけが漏れたときの被害は最長 1 時間、秘密鍵が漏れたときは鍵を消すまで続く。
- App の作成と、鍵の入れ替えを人が行う。入れ替えを忘れても作業は止まらないので、時期は人が覚えておく。
