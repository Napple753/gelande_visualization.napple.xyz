#!/bin/bash
# マージ済みの feature ブランチの後始末をする(ホストの macOS で実行する)。
#
#   1. その worktree の devcontainer(コンテナ・イメージ・claude-code-* ボリューム)を削除
#   2. worktree を削除
#   3. ローカルブランチを削除(git branch -d)
#
# 使い方:
#   scripts/cleanup-merged.sh                  # 対象を表示するだけ(dry-run)
#   scripts/cleanup-merged.sh --yes            # 実際に削除する
#   scripts/cleanup-merged.sh --prune-orphans  # どのコンテナからも参照されない
#                                              # devcontainer のボリューム・イメージも対象にする
#   scripts/cleanup-merged.sh --yes feature/issue0125  # 指定したブランチだけを対象にする
#
# 判定と安全策:
#   - 「マージ済み」は GitHub の PR で判定する(gh pr list --state merged --head)。
#     git branch --merged だと、コミットの無い作りたてのブランチまでマージ済みに見えるため。
#     さらに、ブランチの先端がマージされた PR の head か、PR のマージ先(origin/<base>)に
#     含まれることを確かめる(マージ後に main へ fast-forward したブランチも対象にするため)。
#   - worktree に未コミットの変更・未追跡ファイルがある、devcontainer が起動中、
#     worktree がロックされている、のいずれかなら、そのブランチは丸ごと飛ばす。
#   - git worktree remove は submodule を含む worktree を --force なしでは消せないので、
#     上の確認で clean だった worktree に限って --force を付ける。
#   - ブランチは git branch -d で消す(-D は使わない)。ローカルの main が遅れていると
#     失敗するので、その場合は main を更新してから再実行する。
#
# 削除対象のボリューム名は .devcontainer/devcontainer.json の mounts
# (claude-code-{bashhistory,config}-${devcontainerId})に合わせている。mounts を変えたらここも直す。
# 全 worktree が共有する vscode ボリュームと ../.pnpm-store には触れない。
#
# macOS 標準の bash 3.2 で動くように書いている(連想配列・mapfile は使わない)。

set -euo pipefail

YES=0
PRUNE_ORPHANS=0
ONLY="" # 指定されたブランチ(改行区切り)。空ならマージ済みのものすべて
for arg in "$@"; do
  case "$arg" in
    --yes | -y) YES=1 ;;
    --prune-orphans) PRUNE_ORPHANS=1 ;;
    -h | --help)
      sed -n '2,/^$/s/^# \{0,1\}//p' "$0"
      exit 0
      ;;
    -*)
      echo "不明な引数: $arg" >&2
      exit 2
      ;;
    *) ONLY="$ONLY$arg"$'\n' ;;
  esac
done

VOLUME_PATTERN='^claude-code-(bashhistory|config)-[a-z0-9]+$'

info() { printf '%s\n' "$*"; }
warn() { printf '  ! %s\n' "$*" >&2; }

# 削除系のコマンドは必ずここを通す。dry-run では表示だけする。
run() {
  if [ "$YES" -eq 1 ]; then
    printf '  $ %s\n' "$*"
    "$@"
  else
    printf '  [dry-run] %s\n' "$*"
  fi
}

# --- 前提の確認 -------------------------------------------------------------

if [ -f /.dockerenv ] || [ -n "${REMOTE_CONTAINERS:-}" ] || [ -n "${CODESPACES:-}" ]; then
  echo "コンテナの中では実行できません。ホストのターミナルで実行してください。" >&2
  exit 1
fi

command -v gh >/dev/null 2>&1 || {
  echo "gh が見つかりません。" >&2
  exit 1
}

DOCKER=0
if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  DOCKER=1
else
  info "docker に接続できないので、devcontainer の削除は飛ばします。"
fi

CURRENT_TOP=$(git rev-parse --show-toplevel)

info "origin を fetch します。"
git fetch --prune --quiet origin

# --- ブランチごとの処理 -----------------------------------------------------

# 指定ブランチを checkout している worktree のパス(無ければ空)
worktree_of() {
  git worktree list --porcelain | awk -v ref="refs/heads/$1" '
    /^worktree / { path = substr($0, 10) }
    $0 == "branch " ref { print path; exit }
  '
}

worktree_is_locked() {
  git worktree list --porcelain | awk -v p="$1" '
    /^worktree / { cur = substr($0, 10) }
    cur == p && /^locked/ { found = 1 }
    END { exit found ? 0 : 1 }
  '
}

# そのブランチから出たマージ済み PR があり、ブランチの先端が PR の head か
# マージ先の origin/<base> に含まれるなら成功
is_merged_pr_branch() {
  local branch=$1 tip head base
  tip=$(git rev-parse "refs/heads/$branch")
  while read -r head base; do
    [ -n "$head" ] || continue
    if git cat-file -e "$head^{commit}" 2>/dev/null &&
      git merge-base --is-ancestor "$tip" "$head"; then
      return 0
    fi
    if git rev-parse -q --verify "refs/remotes/origin/$base" >/dev/null &&
      git merge-base --is-ancestor "$tip" "refs/remotes/origin/$base"; then
      return 0
    fi
  done <<EOF
$(gh pr list --state merged --head "$branch" --limit 100 \
    --json headRefOid,baseRefName --jq '.[] | "\(.headRefOid) \(.baseRefName)"')
EOF
  return 1
}

found=0
for branch in $(git for-each-ref --format='%(refname:short)' 'refs/heads/feature/'); do
  if [ -n "$ONLY" ] && ! printf '%s' "$ONLY" | grep -qxF "$branch"; then
    continue
  fi
  if ! is_merged_pr_branch "$branch"; then
    continue
  fi
  found=1
  info ""
  info "== $branch(マージ済み)"

  wt=$(worktree_of "$branch")
  containers=""

  # 削除を始める前に、飛ばす条件をすべて確かめる
  if [ -n "$wt" ]; then
    if [ "$wt" = "$CURRENT_TOP" ]; then
      warn "実行中の worktree なので飛ばします: $wt"
      continue
    fi
    if worktree_is_locked "$wt"; then
      warn "worktree がロックされているので飛ばします: $wt"
      continue
    fi
    if [ -d "$wt" ] && [ -n "$(git -C "$wt" status --porcelain)" ]; then
      warn "未コミットの変更か未追跡ファイルがあるので飛ばします: $wt"
      git -C "$wt" status --short | sed 's/^/      /' >&2
      continue
    fi
    if [ "$DOCKER" -eq 1 ]; then
      containers=$(docker ps -aq --filter "label=devcontainer.local_folder=$wt")
      if [ -n "$(docker ps -q --filter "label=devcontainer.local_folder=$wt")" ]; then
        warn "devcontainer が起動中なので飛ばします(VS Code のウィンドウを閉じてから再実行): $wt"
        continue
      fi
    fi
  fi

  # 1. devcontainer。コンテナを消すとボリュームとの対応が分からなくなるので、先に控える
  if [ -n "$containers" ]; then
    volumes=""
    images=""
    for c in $containers; do
      volumes="$volumes $(docker inspect -f '{{range .Mounts}}{{if eq .Type "volume"}}{{.Name}} {{end}}{{end}}' "$c")"
      images="$images $(docker inspect -f '{{.Image}}' "$c")"
    done
    for c in $containers; do
      run docker rm "$c"
    done
    for v in $volumes; do
      if printf '%s\n' "$v" | grep -Eq "$VOLUME_PATTERN"; then
        run docker volume rm "$v"
      fi
    done
    for i in $(printf '%s\n' $images | sort -u); do
      # このブランチのコンテナ以外が使っているイメージは消さない
      if [ -z "$(docker ps -aq --filter "ancestor=$i" | grep -vxF "$containers" || true)" ]; then
        run docker image rm "$i"
      fi
    done
  fi

  # 2. worktree(clean であることは上で確かめた)
  if [ -n "$wt" ]; then
    if [ -d "$wt" ]; then
      run git worktree remove --force "$wt"
    else
      run git worktree prune
    fi
  fi

  # 3. ローカルブランチ。-d は upstream が残っているとそれと比べるので、マージ後に main へ
  #    fast-forward したブランチは拒まれる。その場合は upstream を外し、HEAD と比べ直す。
  if ! run git branch -d "$branch" 2>/dev/null; then
    if ! { git branch --unset-upstream "$branch" 2>/dev/null &&
      run git branch -d "$branch"; }; then
      warn "ブランチを消せませんでした。実行中の worktree のブランチ(main)を origin/main まで更新してから再実行してください。"
    fi
  fi
done

[ "$found" -eq 1 ] || info "マージ済みの feature ブランチはありません。"

# --- 孤立した devcontainer の残骸 -------------------------------------------

if [ "$PRUNE_ORPHANS" -eq 1 ] && [ "$DOCKER" -eq 1 ]; then
  info ""
  info "== どのコンテナからも参照されない devcontainer の残骸(他のプロジェクトの分も含む)"
  for v in $(docker volume ls -q --filter dangling=true | grep -E "$VOLUME_PATTERN" || true); do
    run docker volume rm "$v"
  done
  # devcontainer が作ったイメージ(devcontainer.metadata ラベル付き)のうち、タグが外れたもの
  for i in $(docker images -q --filter dangling=true --filter label=devcontainer.metadata); do
    if [ -z "$(docker ps -aq --filter "ancestor=$i")" ]; then
      run docker image rm "$i"
    fi
  done
fi

if [ "$YES" -eq 0 ]; then
  info ""
  info "dry-run でした。削除するには --yes を付けて実行してください。"
fi
