#!/bin/bash
# Link the host's Claude Code instructions into the container's config dir.
#
# devcontainer.json bind-mounts the host's ~/.claude read-only at
# ~/.claude-host. The config dir itself (CLAUDE_CONFIG_DIR, ~/.claude) is a
# container volume, because Claude Code writes its login, transcripts and
# session state there. This script (postStartCommand, run as node on every
# start) points the instruction files in the volume at the read-only host
# copies, so edits on the host show up without a rebuild and nothing in the
# container can change them.
#
# skills/ is not linked: on the host it holds only the skills Claude Code syncs
# from claude.ai, which Claude Code writes itself.
set -euo pipefail

HOST=/home/node/.claude-host
DEST=/home/node/.claude

for name in CLAUDE.md settings.json agents commands; do
  if [ -e "$HOST/$name" ]; then
    # Replace what is there: a link from an earlier start, or the empty file a
    # former single-file bind mount left in the volume.
    rm -rf "${DEST:?}/$name"
    ln -s "$HOST/$name" "$DEST/$name"
    echo "Linked $DEST/$name -> $HOST/$name"
  fi
done
