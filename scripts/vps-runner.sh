#!/usr/bin/env bash
# GitHub Actions-runner for Fjell på den egne VPS-en, så Linux-jobbene i CI (core, layers, i18n, cargo-deny, fjell-shell, frontend,
# Playwright uten ytelsesmålingene og nattlig e2e) kjører gratis der i stedet for på GitHubs maskiner. Se docs/DEPLOY-VPS.md, del 3.
# Kjøres én gang som root:
#
#   sudo bash scripts/vps-runner.sh <registreringstoken>
#
# Tokenet: GitHub → fjell → Settings → Actions → Runners → «New self-hosted runner». Det står i kommandoen
# «./config.sh --url … --token XXXX» på den siden og gjelder i én time. Skriptet lagrer det ikke.
#
# Etterpå: Settings → Secrets and variables → Actions → Variables → New repository variable
#   CI_RUNNER = ["self-hosted","linux","fjell"]
# Uten variabelen kjører alt på GitHub som før. Fjern den for å gå tilbake.
#
# Runneren kjører som brukeren gh-runner (den samme som Zero Inbox-runnerne bruker, uten sudo), i en egen mappe.
# Kjøres skriptet en gang til, installeres bare det som mangler.
set -euo pipefail

TOKEN="${1:-}"
REPO_URL="${REPO_URL:-https://github.com/robertkolakowski-ai/fjell}"
RUNNER_USER="${RUNNER_USER:-gh-runner}"
DST="${DST:-/home/$RUNNER_USER/actions-runner-fjell}"
NAME="${NAME:-vps-fjell}"
LABELS="self-hosted,linux,fjell"

log() { echo "→ $*"; }
die() { echo "FEIL: $*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Kjør som root (sudo)."

# 1. Systempakker: kompilator og pkg-config (Rust), Python (just layers, just i18n), git og curl.
log "Systempakker"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq build-essential pkg-config python3 git curl ca-certificates >/dev/null

# 2. Brukeren runneren kjører som. Finnes den (Zero Inbox), brukes den som den er.
if ! id "$RUNNER_USER" >/dev/null 2>&1; then
  log "Lager brukeren $RUNNER_USER (uten sudo)"
  useradd --create-home --shell /bin/bash "$RUNNER_USER"
fi
RHOME="$(getent passwd "$RUNNER_USER" | cut -d: -f6)"

# 3. Rust for runner-brukeren (rustup i hjemmemappen, ingen sudo). Jobbene velger selv verktøykjeden med dtolnay/rust-toolchain.
if [ ! -x "$RHOME/.cargo/bin/rustup" ]; then
  log "Installerer rustup (stable, rustfmt og clippy) for $RUNNER_USER"
  sudo -u "$RUNNER_USER" -H bash -c 'curl --proto "=https" --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain stable -c rustfmt,clippy'
else
  log "rustup finnes allerede for $RUNNER_USER"
fi

# 4. Chromiums systembiblioteker for Playwright (krever root; selve nettleseren henter jobben uten sudo).
if ! command -v npx >/dev/null 2>&1; then
  log "Installerer Node (bare for å hente Chromiums systembiblioteker)"
  apt-get install -y -qq nodejs npm >/dev/null
fi
log "Chromiums systembiblioteker"
npx --yes playwright@1 install-deps chromium >/dev/null

# 5. Selve runneren.
if [ -f "$DST/.runner" ]; then
  log "Runneren er allerede registrert i $DST. Ingenting mer å gjøre."
  exit 0
fi
[ -n "$TOKEN" ] || die "Mangler registreringstoken. Se toppen av skriptet for hvor du finner det."

case "$(uname -m)" in
  x86_64) ARCH=x64 ;;
  aarch64|arm64) ARCH=arm64 ;;
  *) die "Ukjent arkitektur: $(uname -m)" ;;
esac
# Samme versjon som Zero Inbox-runneren hvis den finnes, ellers siste utgivelse. Runneren oppdaterer seg selv etterpå.
if [ -x "$RHOME/actions-runner/config.sh" ]; then
  VERSION="$(cd "$RHOME/actions-runner" && sudo -u "$RUNNER_USER" ./config.sh --version | tr -d '[:space:]')"
else
  VERSION="$(curl -fsSL https://api.github.com/repos/actions/runner/releases/latest | python3 -c 'import json,sys; print(json.load(sys.stdin)["tag_name"].lstrip("v"))')"
fi
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "Kunne ikke finne runnerversjonen («$VERSION»)."
log "Runner $VERSION ($ARCH) → $DST som $NAME"

install -d -o "$RUNNER_USER" -g "$RUNNER_USER" "$DST"
TARBALL="actions-runner-linux-$ARCH-$VERSION.tar.gz"
sudo -u "$RUNNER_USER" curl -fsSL -o "$DST/$TARBALL" "https://github.com/actions/runner/releases/download/v$VERSION/$TARBALL"
sudo -u "$RUNNER_USER" tar -xzf "$DST/$TARBALL" -C "$DST"
rm -f "$DST/$TARBALL"

cd "$DST"
sudo -u "$RUNNER_USER" ./config.sh --unattended --url "$REPO_URL" --token "$TOKEN" --name "$NAME" --labels "$LABELS" --work _work
./svc.sh install "$RUNNER_USER"
./svc.sh start
./svc.sh status | head -5
echo
echo "Ferdig. Runneren skal stå som «Idle» under Settings → Actions → Runners."
echo "Sett så repo-variabelen CI_RUNNER til [\"self-hosted\",\"linux\",\"fjell\"] (Settings → Secrets and variables → Actions → Variables)."
