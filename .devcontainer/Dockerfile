FROM node:26-bookworm

ARG TZ
ENV TZ="$TZ"

ARG CLAUDE_CODE_VERSION=latest
ARG PLAYWRIGHT_VERSION=1.65.1

# Install basic development tools and iptables/ipset/dnsmasq (firewall; the
# allowlist is built per domain through dnsmasq, docs/adr/20261230123556).
RUN apt-get update && apt-get install -y --no-install-recommends \
  less \
  git \
  procps \
  sudo \
  fzf \
  zsh \
  man-db \
  unzip \
  gnupg2 \
  gh \
  iptables \
  ipset \
  dnsmasq-base \
  iproute2 \
  dnsutils \
  jq \
  openssl \
  nano \
  vim \
  && apt-get clean && rm -rf /var/lib/apt/lists/*

# Install Chromium's native runtime libraries (glibc/gtk/nss/etc.) so that the
# app can be opened and screenshotted with Playwright in the container.
# Done at build time, as root: the postStartCommand firewall later locks down egress to an
# allowlist that does not include apt or the Playwright CDN, and the node
# user has no passwordless sudo for apt, so this can't be done at runtime.
RUN npx -y playwright@${PLAYWRIGHT_VERSION} install-deps chromium && \
  apt-get clean && rm -rf /var/lib/apt/lists/*

# Ensure default node user has access to /usr/local/share
RUN mkdir -p /usr/local/share/npm-global && \
  chown -R node:node /usr/local/share

ARG USERNAME=node

# Persist bash history.
RUN SNIPPET="export PROMPT_COMMAND='history -a' && export HISTFILE=/commandhistory/.bash_history" \
  && mkdir /commandhistory \
  && touch /commandhistory/.bash_history \
  && chown -R $USERNAME /commandhistory

# Set `DEVCONTAINER` environment variable to help with orientation
ENV DEVCONTAINER=true

# Create workspace and config directories and set permissions
RUN mkdir -p /workspace /home/node/.claude && \
  chown -R node:node /workspace /home/node/.claude

WORKDIR /workspace

ARG GIT_DELTA_VERSION=0.18.2
RUN ARCH=$(dpkg --print-architecture) && \
  wget "https://github.com/dandavison/delta/releases/download/${GIT_DELTA_VERSION}/git-delta_${GIT_DELTA_VERSION}_${ARCH}.deb" && \
  sudo dpkg -i "git-delta_${GIT_DELTA_VERSION}_${ARCH}.deb" && \
  rm "git-delta_${GIT_DELTA_VERSION}_${ARCH}.deb"

# Set up non-root user
USER node

# Install global packages
ENV NPM_CONFIG_PREFIX=/usr/local/share/npm-global
ENV PATH=$PATH:/usr/local/share/npm-global/bin

# Set the default shell to zsh rather than sh
ENV SHELL=/bin/zsh

# Set the default editor and visual
ENV EDITOR=nano
ENV VISUAL=nano

# Default powerline10k theme
ARG ZSH_IN_DOCKER_VERSION=1.2.0
RUN sh -c "$(wget -O- https://github.com/deluan/zsh-in-docker/releases/download/v${ZSH_IN_DOCKER_VERSION}/zsh-in-docker.sh)" -- \
  -p git \
  -p fzf \
  -a "source /usr/share/doc/fzf/examples/key-bindings.zsh" \
  -a "source /usr/share/doc/fzf/examples/completion.zsh" \
  -a "export PROMPT_COMMAND='history -a' && export HISTFILE=/commandhistory/.bash_history" \
  -x

# Install Claude Code
RUN npm install -g @anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}

# Install pnpm at build time, before the runtime firewall is up. Installed from
# npm rather than through corepack: corepack is not bundled with Node.js 25+,
# and pnpm's own docs install it with npm. The store location is set by
# `pnpm_config_store_dir` in devcontainer.json's containerEnv.
# Keep in sync with "packageManager" in package.json.
ARG PNPM_VERSION=12.21.0
RUN npm install -g pnpm@${PNPM_VERSION}

# Pre-download the Chromium browser binary into the image (same rationale
# as the install-deps step above: no network for this once the runtime
# firewall is up). Cached under /home/node/.cache/ms-playwright.
RUN npx -y playwright@${PLAYWRIGHT_VERSION} install chromium

# Copy and set up firewall script
COPY init-firewall.sh /usr/local/bin/
USER root
RUN chmod +x /usr/local/bin/init-firewall.sh && \
  echo "node ALL=(root) NOPASSWD: /usr/local/bin/init-firewall.sh" > /etc/sudoers.d/node-firewall && \
  chmod 0440 /etc/sudoers.d/node-firewall

# gh-agent: GitHub for Claude Code as a GitHub App, without giving it the App's
# key or tokens (.devcontainer/README.md). The key, the installation tokens and
# the relay repository live in /var/lib/gh-agent (a volume, devcontainer.json),
# owned by the system user ghagent. node reaches them only through the core
# script, by sudo.
# Both scripts are root-owned, so neither node nor ghagent can change them.
# origin (this repository on GitHub) is redirected to the relay for every git
# in the container except core's, so `git fetch origin` reads the relay and
# `git push origin` fails (node cannot write there); pushes go through
# `gh-agent push`.
COPY gh-agent/gh-agent /usr/local/bin/gh-agent
COPY gh-agent/core /usr/local/libexec/gh-agent/core
RUN chmod 0755 /usr/local/bin/gh-agent /usr/local/libexec/gh-agent/core && \
  useradd --system --user-group --home-dir /var/lib/gh-agent --no-create-home \
    --shell /usr/sbin/nologin ghagent && \
  install -d -o ghagent -g ghagent -m 0755 /var/lib/gh-agent && \
  echo "node ALL=(ghagent) NOPASSWD: /usr/local/libexec/gh-agent/core" > /etc/sudoers.d/node-gh-agent && \
  chmod 0440 /etc/sudoers.d/node-gh-agent && \
  for u in git@github.com:Napple753/gelande_visualization.napple.xyz.git \
    git@github.com:Napple753/gelande_visualization.napple.xyz \
    https://github.com/Napple753/gelande_visualization.napple.xyz.git \
    https://github.com/Napple753/gelande_visualization.napple.xyz; do \
    git config --system --add url./var/lib/gh-agent/relay.git.insteadOf "$u"; \
  done && \
  git config --system --add safe.directory /var/lib/gh-agent/relay.git

# Commits by Claude Code in the container are by the App's bot. Claude Code's
# managed settings give its processes (and only them, not VS Code's git or a
# person's terminal) a git config that includes the bot's identity, which
# `gh-agent login` writes. Until then git ignores the missing include.
RUN install -d -m 0755 /etc/claude-code && \
  printf '%s\n' '{' \
    '  "env": {' \
    '    "GIT_CONFIG_COUNT": "1",' \
    '    "GIT_CONFIG_KEY_0": "include.path",' \
    '    "GIT_CONFIG_VALUE_0": "/var/lib/gh-agent/identity.gitconfig"' \
    '  }' \
    '}' > /etc/claude-code/managed-settings.json && \
  chmod 0644 /etc/claude-code/managed-settings.json
USER node