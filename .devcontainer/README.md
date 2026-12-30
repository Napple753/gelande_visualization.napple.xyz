# 開発コンテナ

Claude Code を権限確認なしで動かしてもホストや外部サービスを壊さないための、隔離された開発環境([ADR 20261230123556](../docs/adr/20261230123556-devcontainer-sandbox-with-default-deny-egress.md))。

## コンテナ内の GitHub 操作(gh-agent)

コンテナ内の Claude には、GitHub の認証情報を渡さない。GitHub の操作は、次の操作だけを許すコマンド `gh-agent` を通して行う。gh-agent は GitHub App として GitHub に接続するので、Claude の push と PR は App の bot(`<App の slug>[bot]`)が行ったことになる。

| コマンド                                                        | 内容                                                                      |
| --------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `gh-agent fetch`                                                | GitHub の最新を取得して `origin/*` を更新する                             |
| `gh-agent push <feature/...>`                                   | `feature/*` のブランチだけを push する。force push はせず、タグも送らない |
| `gh-agent pr create --head <feature/...> --title <t> [--draft]` | main 向けの PR を作る。本文は標準入力で渡す                               |
| `gh-agent issue view <番号>`・`issue list`                      | issue を読む                                                              |
| `gh-agent pr view <番号>`・`pr list`・`pr checks <番号>`        | PR を読む                                                                 |
| `gh-agent doctor`                                               | ホストの GitHub の認証がコンテナに転送されていないかを確かめる            |
| `gh-agent login`                                                | 人が GitHub App の ID と秘密鍵を保存する(Claude には許可していない)       |

merge、release、タグ、任意の `gh api`、ワークフローの操作、issue や PR の編集・コメントは、gh-agent では一切できない。

### 仕組み

- 入口の `/usr/local/bin/gh-agent`([gh-agent/gh-agent](gh-agent/gh-agent))は、Claude と同じユーザー `node` で動く。
- 秘密鍵とトークンを使う部分は、本体の `/usr/local/libexec/gh-agent/core`([gh-agent/core](gh-agent/core))が担う。
  - 本体は `sudo` で専用ユーザー `ghagent` に切り替えて動き、許す操作とブランチ名を検査する。
  - node が ghagent として sudo で実行できるのは、本体だけ。
- App の秘密鍵と ID は volume の `/var/lib/gh-agent/secret/` にある。`ghagent` しか読めない。
- 本体は、使えるトークンが無ければ、秘密鍵で JWT を作り、App のインストールトークン(1 時間で切れる)を発行する。
  - 発行するときに、範囲をこのリポジトリに、権限を Contents の読み書き・Pull requests の読み書き・Issues と Actions の読み取りに絞る。App 自体にそれより広い権限があっても、トークンには付かない。
  - 発行したトークンは `secret/` に置き、残りが 10 分を切るまで使い回す。
  - JWT やトークンは、コマンドラインに載せない(node から `/proc` で見えるため)。
- 本体はワークツリーの中で git を動かさない。
  - やり取りは、`ghagent` が持つ bare リポジトリ `/var/lib/gh-agent/relay.git` を中継にする。
  - push する中身は、git bundle にして標準入力で渡す。
- コンテナ内の git では、`origin` を relay に向けてある(`/etc/gitconfig` の `url.*.insteadOf`)。
  - `git fetch origin` は relay から読む。
  - `git push origin` は relay に書けないので失敗する。

### コミットの作者

- コンテナ内の Claude Code が作るコミットは、author と committer が App の bot になる。
  - `gh-agent login` が、bot の名前とメールアドレス(`<bot のユーザー ID>+<slug>[bot]@users.noreply.github.com`)を `/var/lib/gh-agent/identity.gitconfig` に書く。
  - Claude Code の管理設定 `/etc/claude-code/managed-settings.json`(Dockerfile が作る)の `env` で、git に `GIT_CONFIG_*` を渡し、このファイルを include させる。
  - 管理設定の `env` は Claude Code のプロセスにだけ効く。人が VS Code やターミナルで作るコミットは、これまでどおり人の名前になる。
  - login の前はファイルが無く、git は include を無視する。そのあいだのコミットは人の名前になる。

### 既知の制約

VS Code のサーバーは、Claude と同じユーザー `node` で動く。そのため、下の「初回の準備」の設定をしても、VS Code の helper やソケットを直接呼べば、ホストの GitHub の認証に届く。doctor はこれを `WARN` として示す。gh-agent の制限は、誤操作やふつうのコマンドの範囲での逸脱は防ぐが、Claude が意図して迂回することまでは防がない。ホストの ssh-agent に鍵を載せると、その鍵もコンテナから使える。理由と、採らなかった対策は [ADR 20261230123557](../docs/adr/20261230123557-devcontainer-github-access-through-privilege-separated-gh-agent.md)。

### 初回の準備

1. **ホストの VS Code で、git の設定への認証情報の転送を止める。**
   - Dev Containers は、既定でホストの git の credential helper をコンテナの git の設定に書き込む。書き込まれていると、コンテナ内のふつうの git が、ホストの GitHub の権限でどのリポジトリにも push できてしまう。
   - ホストの VS Code のユーザー設定(`settings.json`)に、次を書く。
     ```json
     "dev.containers.gitCredentialHelperConfigLocation": "none"
     ```
   - SSH agent は、`devcontainer.json` の `remoteEnv` で `SSH_AUTH_SOCK` を空にしてある。
   - Rebuild したあと、コンテナ内で `gh-agent doctor` を実行し、`NG` が無いことを確かめる。App を保存する前は、relay と bot の identity が無いことを示す `NG` が 2 つだけ出る。
   - doctor は、設定ではなく経路そのものを試す。SSH agent のソケットに鍵の一覧を問い合わせ、`git credential fill` と VS Code の helper(`/tmp/vscode-remote-containers-*.js`)を直接呼んで、github.com のパスワードが返るかを確かめる。

2. **GitHub App を作る。**
   - GitHub の Settings → Developer settings → GitHub Apps → New GitHub App で作る。
   - GitHub App name: Claude の bot だとわかる名前。bot の名前(`<slug>[bot]`)になる。
   - Homepage URL: このリポジトリの URL でよい。
   - Webhook: Active を外す。
   - Repository permissions:
     - Contents: Read and write
     - Pull requests: Read and write
     - Issues: Read-only
     - Actions: Read-only(`gh-agent pr checks` で CI の結果を読むため)
     - Metadata: Read-only(自動で付く)
   - **Workflows は付けない。** Workflows が無ければ、`.github/workflows` を変える push は GitHub が拒否する。
   - **Actions は Read-only にとどめる。** 書き込みがあると、デプロイの手動実行やワークフローの再実行ができてしまう。
   - Where can this GitHub App be installed?: Only on this account
   - 作ったら、App の設定画面で Client ID を控え、Private keys の Generate a private key で秘密鍵(.pem)をダウンロードする。
   - Install App から、`Napple753/gelande_visualization.napple.xyz` だけ(Only select repositories)にインストールする。
3. **コンテナのターミナルで `gh-agent login` を実行する。**
   - Client ID(`Iv` で始まる)を入力し、続けて .pem の中身を `-----BEGIN` から `-----END` まで貼り付ける。貼り付けた鍵は画面に出ない。
   - login は、App がこのリポジトリにインストールされていること、発行したトークンでリポジトリを読めることを確かめ、bot の identity を書く。
   - 貼り付けたら、ダウンロードした .pem はホストから消す。鍵は App の設定画面でいつでも作り直せる。

### 秘密鍵の入れ替え(90 日ごと)

秘密鍵に期限は無いが、漏れて気付かなかったときの期間を限るため、90 日ごとに入れ替える([ADR 20261230123558](../docs/adr/20261230123558-gh-agent-authenticates-as-github-app-and-commits-as-bot.md))。期限で切れないので、入れ替えを忘れても Claude の作業は止まらない。時期は人が覚えておく。

1. App の設定画面の Private keys で、新しい秘密鍵を作る。
2. `gh-agent login` をもう一度実行し、新しい鍵を貼り付ける。
3. `gh-agent fetch` が動くことを確かめたら、古い鍵を App の設定画面で削除し、ダウンロードした .pem をホストから消す。

漏れた疑いがあれば、時期を待たずにすぐ鍵を削除する(発行済みのトークンは、最長 1 時間で切れる)。

### 確認

- `gh-agent doctor` に `NG` が無い。
- `cat /var/lib/gh-agent/secret/app-key.pem` と `cat /var/lib/gh-agent/secret/token` が失敗する。
- Claude Code の Bash で `git var GIT_AUTHOR_IDENT` が bot になり、ターミナルでは人の名前になる。
- `gh-agent fetch` のあと、`git log origin/main` が最新になる。
- `gh-agent push main` と `gh-agent push foo` が拒否される。`git push origin HEAD` も失敗する。
- `feature/gh-agent-smoke` を `gh-agent push` し、`gh-agent pr create --draft` で PR を作れる。PR の作成者とコミットの作者が bot になっている。`gh-agent pr checks <番号>` で CI の結果が読める。確かめたら PR を閉じ、ブランチを消す。
- `gh-agent issue view <既存の番号>` で issue が読める。
- `.github/workflows` を変えるコミットの push を、GitHub が拒否する。
