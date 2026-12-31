# YUKIATO

3D SKI & SNOWBOARD LOG — 滑った跡を、立体に。

スキー・スノーボードの GPX を、立体の雪山に重ねて表示する Web ページ(準備中)。

- 公開先: <https://yukiato.napple.xyz>
- 構成: Vue 3 + Vite + TypeScript の静的サイト。Cloudflare Workers の静的アセットとして配信する。

## 開発

開発は開発コンテナの中で行う。VS Code でこのフォルダを開き、「Reopen in Container」を選ぶ。初回の準備(GitHub App など)は [.devcontainer/README.md](.devcontainer/README.md) を参照。

リポジトリは `<外側のフォルダ>/main` に clone する。コンテナは git worktree のために**親フォルダもマウントする**ので、親フォルダにはこのプロジェクトのものだけを置く。

| コマンド                           | 内容                                     |
| ---------------------------------- | ---------------------------------------- |
| `pnpm dev`                         | 開発サーバー(<http://localhost:5174>)    |
| `pnpm build`                       | `dist/` にビルドする                     |
| `pnpm typecheck` / `pnpm lint`     | 型検査 / lint(自動修正つき)              |
| `pnpm test` / `pnpm test:tools`    | アプリのテスト / `tools/` のテスト       |
| `pnpm courses:update`              | コースとリフトのデータを取り直す(下記)   |
| `pnpm roads:update`                | スキー場周辺の道路を取り直す(下記)       |
| `pnpm areas:update`                | スキー場周辺の湖と駐車場を取り直す(下記) |
| `pnpm adr:lint` / `pnpm adr:index` | ADR の検査 / 有効な ADR の一覧の表示     |
| `scripts/cleanup-merged.sh`        | マージ済みのブランチと worktree の後始末 |

## リリース

`feature/*` ブランチから main へのプルリクエストを出し、CI が通ったらマージする。main へのマージで [deploy.yml](.github/workflows/deploy.yml) が動き、本番に公開される。

GitHub の Settings → Secrets and variables → Actions に、次の secrets が要る。

- `CLOUDFLARE_API_TOKEN`: Workers と、ゾーン `napple.xyz` の Workers Routes・DNS を編集できるトークン
- `CLOUDFLARE_ACCOUNT_ID`
- `GA_MEASUREMENT_ID`: Google アナリティクスの測定 ID(`G-` で始まる値)。無いと、計測しないまま公開される

## 利用状況の計測

本番のサイトだけ、Google アナリティクス(GA4)で利用状況を計測する。送る内容の正本は [src/lib/analytics.ts](src/lib/analytics.ts)。測定 ID はリポジトリに置かず、公開するときのビルドで secrets から渡す。ただし、配信するプログラムには入るので、サイトを見る人には分かる。画面下のチェックを外すか、ロゴのアイコンを続けて 7 回押すと、そのブラウザでは計測しない。

GA4 の管理画面で、次の設定が要る。

- データストリームの「拡張計測機能」で、「ファイルのダウンロード」と「フォームの操作」を切る。保存するファイルの名前に、滑った日付が入るため。
- 「カスタム定義」に、イベントスコープのディメンション `result`・`reason`・`mode` を登録する。

## コース・リフト・道路・湖・駐車場のデータ

[src/courses/japan.json](src/courses/japan.json) は、国内のスキー場のコース・リフト・範囲を OpenStreetMap から取り出して簡略化したもの。© OpenStreetMap contributors で、[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) に従う。

[src/courses/roads.json](src/courses/roads.json) は、同じく OpenStreetMap から取り出した、コースから約 2 km 以内の道路(市街地の細い道とトンネルを除く)。出典と利用条件も同じ。

[src/courses/areas.json](src/courses/areas.json) は、同じ範囲の湖・池と駐車場(川、ごく狭いもの、私有や屋内の駐車場を除く)。出典と利用条件も同じ。

新しい登録を取り込むときは `pnpm courses:update`、続けて `pnpm roads:update` と `pnpm areas:update` を実行し、差分を確かめてコミットする。公共の Overpass サーバーに問い合わせるので、必要なときだけ実行する。

## HTML での保存

「このページをHTMLで保存」は、軌跡・地形・コース・道路・湖・駐車場を 1 つの HTML に入れ、通信なしで開けるようにする。保存したページは閲覧専用で、GPX のダウンロードだけができる。ひな形は [vite.savedPage.ts](vite.savedPage.ts) が [src/saved/main.ts](src/saved/main.ts) から作り(`dist/saved.html`)、保存するときにアプリがデータを差し込む。大きさを抑えるため、日本語の書体は入れない。

## オフラインと更新

ホーム画面に追加でき、通信がなくても起動して GPX を解析できる。立体地図の標高だけは、表示のたびに国土地理院から読み込む。

Service Worker は `pnpm build` のときに作る。`pnpm dev` では動かないので、確かめるときは `pnpm exec wrangler dev` で `dist/` を配信する。ただし `wrangler dev` は、動かしている間に `dist/` を作り直しても同じ ETag を返すので、更新を試すときは起動し直す。

新しい版を公開すると、記録を開いていない画面は自動で切り替わり、開いている画面には更新の知らせが出る([src/state/update.ts](src/state/update.ts))。

## 設計の記録

技術選定や方針の決定は [docs/adr/](docs/adr/) に ADR として残す。運用は [CLAUDE.md](CLAUDE.md) を参照。
