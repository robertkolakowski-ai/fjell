#!/usr/bin/env bash
# Fjell VPS-oppsett — en kommando som setter opp VPS-en som Rust-byggmaskin.
# Skal kjøres som root (eller med sudo) på en Ubuntu/Debian VPS.
# Brukes:  bash scripts/vps-setup.sh            (interaktivt, viser fremdrift)
#        eller: bash scripts/vps-setup.sh --quiet  (minst mulig output)
# Gjør: rustup + just + kloner repoet + kjører full sjekk (just check + i18n +
#       desktop-sjekk) + bygger statisk demo (desktop/dist) for nginx/Caddy.
# Idempotent: allerede installerte komponenter blir ikke gjeninstallert.
set -euo pipefail

REPO_URL="https://github.com/robertkolakowski-ai/fjell.git"
WORKDIR="${FJELL_WORKDIR:-/srv/fjell}"
QUIET=0
[[ "${1:-}" == "--quiet" ]] && QUIET=1

log()  { [[ $QUIET == 0 ]] && echo "→ $*" || true; }
die()  { echo "FEIL: $*" >&2; exit 1; }

command -v root >/dev/null 2>&1 || true
[[ $(id -u) == 0 ]] || die "Kjør som root: sudo bash scripts/vps-setup.sh"

# 1. Rust toolchain (stable). `minimal`-profilen gir rustc + cargo, men IKKE
#    rustfmt/clippy — og `just check` kjører `cargo fmt --check` + `cargo clippy`.
#    Komponentene legges til ubetinget (idempotent, også når rustup allerede er installert).
if ! command -v cargo >/dev/null 2>&1; then
  log "Installerer Rust (rustup, stable)…"
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --default-toolchain stable --profile minimal
  # shellcheck disable=SC1091
  . "$HOME/.cargo/env"
else
  log "Rust allerede installert: $(cargo --version)"
fi

log "Sikter rustfmt + clippy (del av just check)…"
rustup component add rustfmt clippy
cargo fmt --version && cargo clippy --version

# 2. just — oppskriftsverktøyet som CI og dokumentasjon bruker.
if ! command -v just >/dev/null 2>&1; then
  log "Installerer just…"
  cargo install just --locked
else
  log "just allerede installert: $(just --version)"
fi

# 3. Repo — kloner eller oppdateringer eksisterende klon.
log "Fjerner/oppdaterer repoet i $WORKDIR…"
mkdir -p "$WORKDIR"
if [[ -d "$WORKDIR/.git" ]]; then
  git -C "$WORKDIR" fetch --all --tags
  git -C "$WORKDIR" checkout main
  git -C "$WORKDIR" pull --ff-only origin main
else
  rm -rf "$WORKDIR"
  git clone --depth 1 "$REPO_URL" "$WORKDIR"
fi
cd "$WORKDIR"

# 4. Full kjernesjekk (fmt + clippy -D warnings + test + testdata + layers).
log "Kjører just check (Rust-kjernen, 239–252 kjernetester)…"
just check

# 5. i18n-kontroller (paritat, ICE, hardkodet tekst).
log "Kjører just i18n…"
just i18n

# 6. Frontend-sjekk og statisk demo-bygg (nginx/Caddy kan tjenestenne dist/).
if command -v npm >/dev/null 2>&1; then
  log "Frontend-sjekk (svelte-check + tests + kontrast)…"
  cd desktop
  npm install --no-audit --no-fund
  npm run check
  npm run test
  npm run contrast
  log "Bygger statisk demo til desktop/dist…"
  npm run build
  cd ..
else
  log "npm ikke funnet — installerer node via apt (Ubuntu 24.04: node 18)…"
  apt-get update -qq
  apt-get install -y -qq nodejs npm
  log "Gjentar frontend-sjekk…"
  cd desktop
  npm install --no-audit --no-fund
  npm run check
  npm run test
  npm run contrast
  log "Bygger statisk demo til desktop/dist…"
  npm run build
  cd ..
fi

# 7. Oppsummering — sant konstant for skjermleser og logg.
log ""
log "=== OPPSETT FERDIG ==="
log "Repo:        $WORKDIR"
log "Rust:        $(cargo --version)"
log "just:        $(just --version)"
log "Kjernetester: $(cd "$WORKDIR/core" && cargo test --locked 2>/dev/null | grep -o '[0-9]* passed' | tail -1) (se ovenfor for detaljer)"
log "Demo-bygg:   $WORKDIR/desktop/dist  (kan tjenestennes med nginx/Caddy, se docs/DEPLOY-VPS.md)"
log "Neste steg:  Windows-kjernen/installer krever Windows-CI eller Windows-maskin."
echo "OPPSETT FERDIG: $WORKDIR"
