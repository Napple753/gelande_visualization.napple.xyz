#!/bin/sh
# PreToolUse: docs/adr/ に触れる呼び出しだけ ADR ガード(tools/adr/adrHook.ts)に渡す。
# 毎回 node を起動しないよう、入力に docs/adr を含まない呼び出しは即通す。
input=$(cat)
case "$input" in
  *docs/adr*) ;;
  *) exit 0 ;;
esac
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
printf '%s' "$input" | node tools/adr/adrHook.ts
