#!/bin/bash
set -euo pipefail  # Exit on error, undefined vars, and pipeline failures
IFS=$'\n\t'       # Stricter word splitting

# Outbound traffic is default-deny (docs/adr/20261230123556). The allowlist is built per
# DOMAIN through a local DNS server (same ADR): dnsmasq answers the
# container's lookups, forwards only the allowed domains upstream, and adds
# every address it resolves for them to the `allowed-domains` ipset. iptables
# then allows new connections only to addresses in that set. Because the set is
# filled at lookup time, CDN-fronted hosts whose edge IPs rotate keep working
# without re-running this script. The Dockerfile copies this file into the image,
# so a change to ALLOWED_DOMAINS below takes effect only after rebuilding the
# container. Re-run the installed copy (`sudo /usr/local/bin/init-firewall.sh`)
# only if dnsmasq has stopped.

# Allowed domains. Each entry also allows its subdomains (dnsmasq matching).
# Which hosts belong here: hosts needed for development, and hosts the app itself
# reads that are needed to check it in the container.
#
# - vsassets.io: VS Code Marketplace CDN that serves extension files
#   (<publisher>.gallerycdn.vsassets.io / <publisher>.gallery.vsassets.io), used
#   when the container installs customizations.vscode.extensions.
# - mcp-proxy.anthropic.com: Claude Code's connection to claude.ai MCP servers.
# - platform.claude.com: Claude Code's OAuth token endpoint (login and refresh).
# - github.com / githubusercontent.com: git, gh, submodules, api.github.com,
#   codeload, release assets, raw.githubusercontent.com.
# - cyberjapandata.gsi.go.jp: GSI (Geospatial Information Authority of Japan)
#   elevation tiles.
# - overpass-api.de / overpass.private.coffee: public Overpass API servers
#   (OpenStreetMap). Used by the script that builds the bundled ski course and
#   lift data, not by the app itself.
ALLOWED_DOMAINS=(
    "registry.npmjs.org"
    "api.anthropic.com"
    "mcp-proxy.anthropic.com"
    "platform.claude.com"
    "sentry.io"
    "statsig.com"
    "marketplace.visualstudio.com"
    "vscode.blob.core.windows.net"
    "update.code.visualstudio.com"
    "vsassets.io"
    "github.com"
    "githubusercontent.com"
    "cyberjapandata.gsi.go.jp"
    "overpass-api.de"
    "overpass.private.coffee"
)

# Names that are resolved (forwarded upstream) but NOT added to the ipset:
# Docker's own names such as host.docker.internal.
RESOLVE_ONLY_DOMAINS=(
    "docker.internal"
)

# How long an address added by dnsmasq stays allowed (seconds). An expired
# address is re-added on the next upstream lookup. dnsmasq does not refresh the
# timeout of an address that is already in the set, and it only adds addresses
# for answers it gets from upstream (not from its cache), so DNS_MAX_CACHE_TTL
# must stay well below this value: after expiry, the next lookup misses the
# cache within DNS_MAX_CACHE_TTL seconds and re-adds the address.
ALLOWED_IP_TIMEOUT=86400
DNS_MAX_CACHE_TTL=60

STATE_DIR=/run/init-firewall
DNSMASQ_CONF="$STATE_DIR/dnsmasq.conf"
DNSMASQ_PID="$STATE_DIR/dnsmasq.pid"
RESOLV_ORIG="$STATE_DIR/resolv.conf.orig"
mkdir -p "$STATE_DIR"

# 1. Extract Docker DNS info BEFORE any flushing
DOCKER_DNS_RULES=$(iptables-save -t nat | grep "127\.0\.0\.11" || true)

# Reset default policies to ACCEPT before flushing. On a re-run (container
# restart re-triggers postStartCommand, or a manual re-run) the previous run's
# DROP policies would otherwise survive the flush, leaving no ACCEPT rules and
# cutting off all egress (including api.anthropic.com) if the script aborts.
iptables -P INPUT ACCEPT
iptables -P FORWARD ACCEPT
iptables -P OUTPUT ACCEPT

# Stop a dnsmasq left over from a previous run before touching the ipset it uses.
if [ -f "$DNSMASQ_PID" ] && kill "$(cat "$DNSMASQ_PID")" 2>/dev/null; then
    echo "Stopped previous dnsmasq"
    sleep 1
fi
rm -f "$DNSMASQ_PID"

# Flush existing rules and delete existing ipsets
iptables -F
iptables -X
iptables -t nat -F
iptables -t nat -X
iptables -t mangle -F
iptables -t mangle -X
ipset destroy allowed-domains 2>/dev/null || true

# 2. Selectively restore ONLY internal Docker DNS resolution
if [ -n "$DOCKER_DNS_RULES" ]; then
    echo "Restoring Docker DNS rules..."
    iptables -t nat -N DOCKER_OUTPUT 2>/dev/null || true
    iptables -t nat -N DOCKER_POSTROUTING 2>/dev/null || true
    echo "$DOCKER_DNS_RULES" | xargs -L 1 iptables -t nat
else
    echo "No Docker DNS rules to restore"
fi

# 3. Upstream DNS servers: the ones Docker configured. Keep a copy of Docker's
# resolv.conf, because /etc/resolv.conf is pointed at dnsmasq below (Docker
# writes its own version again when the container restarts).
if grep -qE '^nameserver[[:space:]]+' /etc/resolv.conf && \
   ! grep -qE '^nameserver[[:space:]]+127\.0\.0\.1[[:space:]]*$' /etc/resolv.conf; then
    cp /etc/resolv.conf "$RESOLV_ORIG"
fi
if [ ! -f "$RESOLV_ORIG" ]; then
    echo "ERROR: No upstream DNS configuration found (expected Docker's /etc/resolv.conf)"
    exit 1
fi
mapfile -t UPSTREAMS < <(awk '$1 == "nameserver" && $2 ~ /^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$/ {print $2}' "$RESOLV_ORIG")
if [ "${#UPSTREAMS[@]}" -eq 0 ]; then
    echo "ERROR: No IPv4 upstream DNS server in $RESOLV_ORIG"
    exit 1
fi
echo "Upstream DNS: ${UPSTREAMS[*]}"

# 4. The ipset that dnsmasq fills. Entries expire (see ALLOWED_IP_TIMEOUT).
ipset create allowed-domains hash:ip timeout "$ALLOWED_IP_TIMEOUT"

# 5. dnsmasq: listen on 127.0.0.1 only, forward only the allowed domains (and
# Docker's names), add answers for the allowed domains to the ipset, and refuse
# everything else (no default upstream), so other names are not resolvable and
# cannot be used to carry data out over DNS.
if ! getent passwd dnsmasq >/dev/null; then
    useradd --system --no-create-home --shell /usr/sbin/nologin dnsmasq
fi
{
    echo "no-resolv"
    echo "listen-address=127.0.0.1"
    echo "bind-interfaces"
    echo "user=dnsmasq"
    echo "group=nogroup"
    echo "pid-file=$DNSMASQ_PID"
    echo "max-cache-ttl=$DNS_MAX_CACHE_TTL"
    # IPv6 is disabled in the container; avoid clients trying AAAA first.
    echo "filter-AAAA"
    for domain in "${ALLOWED_DOMAINS[@]}" "${RESOLVE_ONLY_DOMAINS[@]}"; do
        for upstream in "${UPSTREAMS[@]}"; do
            echo "server=/$domain/$upstream"
        done
    done
    printf 'ipset='
    printf '/%s' "${ALLOWED_DOMAINS[@]}"
    echo "/allowed-domains"
} > "$DNSMASQ_CONF"
dnsmasq --conf-file="$DNSMASQ_CONF"
echo "Started dnsmasq"

# Point the container's resolver at dnsmasq, keeping Docker's search/options.
# Write in place: /etc/resolv.conf is a bind mount managed by Docker.
{
    echo "nameserver 127.0.0.1"
    grep -vE '^nameserver[[:space:]]+' "$RESOLV_ORIG" || true
} > "$STATE_DIR/resolv.conf.new"
cat "$STATE_DIR/resolv.conf.new" > /etc/resolv.conf

# Get host IP from default route
HOST_IP=$(ip route | grep default | cut -d" " -f3)
if [ -z "$HOST_IP" ]; then
    echo "ERROR: Failed to detect host IP"
    exit 1
fi
HOST_NETWORK=$(echo "$HOST_IP" | sed "s/\.[0-9]*$/.0\/24/")
echo "Host network detected as: $HOST_NETWORK"

# 6. Inbound: replies to our own connections, loopback, and the host network.
# (No rules accepting by source port 53/22: replies come in as ESTABLISHED.)
iptables -A INPUT -m state --state ESTABLISHED,RELATED -j ACCEPT
iptables -A INPUT -i lo -j ACCEPT
iptables -A INPUT -s "$HOST_NETWORK" -j ACCEPT

# 7. Outbound. Order matters.
iptables -A OUTPUT -m state --state ESTABLISHED,RELATED -j ACCEPT
# Only dnsmasq may talk to the upstream DNS servers. (Docker's embedded DNS is
# 127.0.0.11 on loopback and is DNATed to another port, so match the address.)
for upstream in "${UPSTREAMS[@]}"; do
    iptables -A OUTPUT -d "$upstream" -m owner --uid-owner dnsmasq -j ACCEPT
    iptables -A OUTPUT -d "$upstream" -j REJECT
done
iptables -A OUTPUT -d 127.0.0.11 -j REJECT
# Loopback (includes the dnsmasq listener on 127.0.0.1:53).
iptables -A OUTPUT -o lo -j ACCEPT
# No other DNS anywhere (bypassing dnsmasq).
iptables -A OUTPUT -p udp --dport 53 -j REJECT
iptables -A OUTPUT -p tcp --dport 53 -j REJECT
# Host network (VS Code etc.), except SSH; DNS is already rejected above.
iptables -A OUTPUT -d "$HOST_NETWORK" -p tcp --dport 22 -j REJECT
iptables -A OUTPUT -d "$HOST_NETWORK" -j ACCEPT
# Everything else (including SSH to github.com) only to allowed addresses.
iptables -A OUTPUT -m set --match-set allowed-domains dst -j ACCEPT

# Default policies, and an explicit REJECT for immediate feedback.
iptables -P INPUT DROP
iptables -P FORWARD DROP
iptables -P OUTPUT DROP
iptables -A OUTPUT -j REJECT --reject-with icmp-admin-prohibited

echo "Firewall configuration complete"
echo "Verifying firewall rules..."
if curl --connect-timeout 5 https://example.com >/dev/null 2>&1; then
    echo "ERROR: Firewall verification failed - was able to reach https://example.com"
    exit 1
else
    echo "Firewall verification passed - unable to reach https://example.com as expected"
fi

# DNS must not bypass dnsmasq (this script runs as root, not the dnsmasq user).
if dig +time=2 +tries=1 @"${UPSTREAMS[0]}" example.com >/dev/null 2>&1; then
    echo "ERROR: Firewall verification failed - able to query upstream DNS ${UPSTREAMS[0]} directly"
    exit 1
else
    echo "Firewall verification passed - upstream DNS is reachable only through dnsmasq"
fi

# Verify GitHub API access (resolved through dnsmasq, added to the ipset)
if ! curl --connect-timeout 5 https://api.github.com/zen >/dev/null 2>&1; then
    echo "ERROR: Firewall verification failed - unable to reach https://api.github.com"
    exit 1
else
    echo "Firewall verification passed - able to reach https://api.github.com as expected"
fi
