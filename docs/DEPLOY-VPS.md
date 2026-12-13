# VPS — hvordan du kan bruke serveren din

**Enkleste vei:** kjør dette på VPS-en (som root) — det laster skriptet direkte
fra GitHub `main` og kjører det, **uten å trenge lokal klon**:

```sh
sudo curl -fsSL -o /tmp/vps-setup.sh https://raw.githubusercontent.com/robertkolakowski-ai/fjell/main/scripts/vps-setup.sh && sudo bash /tmp/vps-setup.sh
```

Eller, direkte i ett steg:

```sh
sudo bash -c 'curl -fsSL https://raw.githubusercontent.com/robertkolakowski-ai/fjell/main/scripts/vps-setup.sh | bash'
```

Samme skrift som `scripts/vps-setup.sh` i repoet: det installerer Rust + just,
kloner repoet, kjører hele kjernen-sjekken (`just check`), i18n, frontend-sjekk
og bygget av statisk demo. Det er idempotent — kjør den flere ganger uten
bivirkninger. Hvis du allerede har repoet klonet, kan du også bare
`git pull && sudo bash scripts/vps-setup.sh`.

Fjell er en **lokal desktop-app**: den scanner bildene på maskinen der den kjører,
sletter ingenting uten bekreftelse, og har ingen backend. En VPS kan derfor **ikke**
kjøre appen som en tjeneste — og det er forsikringen om at bildene aldri forlader
brukerens maskin. Det står i `PERSONVERN`/`FULLVERDIG-PLAN` og er en vilkår for
ikke-kommersiell modellen.

Men VPS-en har **to realistiske og svært nyttige bruksområder** — begge er direkte
tilknyttet det som er queuet i `docs/agent-graph/status.md`.

## 1. VPS som Rust-byggmaskin (høyeste prioritert)

Det største gjenstående arbeidet er **Rust-kjernen** (`fjell-core`, `fjell-fs`,
`fjell-ffi`, `fjell-cli`, `fjell-models`) og Tauri-skallet. I utviklingsmiljøet
hvor agenten jobber er verktøykassen ufullstendig: ingen `rustc`/`cargo`, og
`crates.io`/`static.rust-lang.org` er sperret. På en normal VPS er alt dette
fritt — en VPS **løsninger på hele den delen av kjøkkenbenken**.

### Sett opp

```sh
# 1. Rust toolchain (stable)
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --default-toolchain stable

# 2. Klon repoet
git clone https://github.com/robertkolakowski-ai/fjell.git
cd fjell

# 3. Installer just (for å bruke samme oppskriftene som CI)
cargo install just
```

### Kjøre hele kjernen-kontrollen (gjøres på VPS, ikke lokalt)

```sh
just check        # fmt + clippy -D warnings + test + testdata + layers
just i18n         # paritet, ICE, hardkodet tekst, selvtester
```

### Bygge desktop-appen og Windows-installeren

```sh
cd desktop
npm install
# Tauri-skallet krever plattformspesifikke vinduer/biblioteker:
# - Linux-VPS: bygger Linux-pakken (tauri build --bundle deb/appimage)
# - Windows-installer: bygger best på en Windows-maskin/CI (Windows-VPSer
#   ikke installerbar på Linux uten WSL2+X11/wine — se nedenfor)
```

**Merk:** Windows-kjernen og Windows-installer (`NSIS`) krever enten en
Windows-maskin, Windows-CI eller WSL2 med X11/VNC for å fullføres. En Linux-VPS
kan **kompile Rust-kjernen og kringkaste FS-adapter for Linux**, men Windows-
kjernen krever `windows-latest` (GitHub Actions) eller ekte Windows.

### 2. VPS som selvtjent demo-vert (Erstattar for Vercel)

Frontenden er statisk HTML/JS (~145 kB gzip) og kan selvtjenes på VPS-en —
dette er **gratis, ingen tredjepart**, og passer hobbymodellen.

```sh
cd fjell
cd desktop && npm install && npm run build
cd ..
```

**nginx:**

```nginx
server {
    listen 80;
    server_name demo.dittdomaen.no;
    root /var/www/fjell/desktop/dist;
    index index.html;
    location / { try_files $uri $uri/ /index.html; }
}
```

**Eller Caddy** (auto-HTTPS med ditt domener):

```
demo.dittdomaen.no {
    root * /var/www/fjell/desktop/dist
    file_server
}
```

Nettleseren kjører fullstendig UI med `MockBridge` (mock-bibliotek) — en
interaktiv demonstrasjon av grensesnittet, samme som på Vercel.

## 3. VPS som CI-runner (GitHub Actions)

Linux-jobbene i CI kjører på VPS-en når repo-variabelen `CI_RUNNER` er satt. Det sparer GitHub-minutter (retningslinjen er
egen maskin først, GitHub bare der det må). Uten variabelen kjører alt på `ubuntu-latest` som før.

**Sett opp én gang** (som root på VPS-en):

1. GitHub → fjell → Settings → Actions → Runners → **New self-hosted runner**. Kopier tokenet fra kommandoen
   `./config.sh --url … --token XXXX`. Det gjelder i én time.
2. `sudo bash scripts/vps-runner.sh <token>`. Skriptet installerer byggverktøy, rustup for runner-brukeren `gh-runner` og
   Chromiums systembiblioteker, og registrerer runneren `vps-fjell` (etiketter `self-hosted,linux,fjell`) som systemd-tjeneste.
   Det bruker samme bruker som Zero Inbox-runnerne, men egen mappe (`/home/gh-runner/actions-runner-fjell`). Kjøres det en gang til,
   installeres bare det som mangler.
3. Settings → Secrets and variables → Actions → Variables: `CI_RUNNER` = `["self-hosted","linux","fjell"]`.

**Hva kjører hvor**

| Jobb | Maskin |
|---|---|
| `core` (`just check`, cargo-deny), `layers`, `i18n` | VPS |
| `desktop` → `deny` og `frontend` (fjell-shell, kontrast, Vitest, svelte-check, vite build, Playwright uten ytelsesmålingene) | VPS |
| `nightly` → `e2e` (uten ytelsesmålingene) | VPS |
| `desktop` → `perf` (Playwright-ytelse p95) | `ubuntu-latest` (én maskin) |
| `nightly` → `bench` | `ubuntu-latest` (+ `windows-latest` ved manuell kjøring) |
| `desktop` → `desktop`, `nightly` → `desktop-windows`, `e2e-windows`, `update-e2e` | `windows-latest`, **bare på forespørsel** (Actions → Run workflow) |
| `beta` | `windows-latest`, **automatisk** ved sammenslåing til `main` som rører appen (og manuelt) |
| `release` | `windows-latest`, ved versjonstagg |

- **Ytelsen måles ikke på VPS-en.** Maskinen deler last med andre tjenester, så p95-tall derfra sier ingenting. Testene med «p95» i
  tittelen hoppes over der (`--grep-invert p95`) og kjøres i `perf` på én `ubuntu-latest`-maskin. `just bench` blir også hos GitHub.
- **Windows bare på forespørsel** (eiers beslutning 2026-12-12), med ett unntak (2026-12-13): `beta` bygger automatisk ved sammenslåing til `main`, slik at «Installer på PC» gir siste versjon. Ingen annen Windows-jobb kjører automatisk på PR, push eller om natten. Kjør `desktop`, `e2e-windows` eller `update-e2e` manuelt før en utgivelse eller når Windows-kode endres.
- **cargo-deny kjører som binær**, ikke som `cargo-deny-action`: actionen trenger Docker, og runneren har det ikke.
- **Én runner, én jobb om gangen.** Playwright bruker fast port 1420, så to Fjell-runnere på samme maskin ville kollidert.
- **Disk:** Rust-bygg i `/home/gh-runner/actions-runner-fjell/_work` tar noen GB. Rydd med `sudo rm -rf …/_work/fjell/fjell/*/target`
  ved behov. Byggbufferet ligger uansett hos GitHub (`Swatinem/rust-cache`).
- **Gå tilbake:** slett variabelen `CI_RUNNER`. Fjerne runneren: `cd /home/gh-runner/actions-runner-fjell && sudo ./svc.sh uninstall`,
  og slett den under Settings → Actions → Runners.

## Sammendrag

| Bruk av VPS | Mulig? | Verdi |
|---|---|---|
| Rust-byggmaskin (kjernen, skallet, tester) | ✅ | **Løser den største queuede posten** — hele Rust-kjernen blir bygget og verifisert |
| Selvetjent demo-vert (nginx/Caddy) | ✅ | Verdens enkleste distribusjon av UI-demoen, ingen tredjepart |
| Playwright e2e / axe på Linux-Chromium | ✅ | Grønn verifisering av grensenisjef |
| CI-runner for Linux-jobbene (del 3) | ✅ | Gratis minutter: alt utenom Windows og ytelsesmålinger kjører på VPS-en |
| Windows-kjernen / Windows-installer | ⚠️ | Krever Windows (CI `windows-latest` eller ekte maskin); Linux-VPS kan ikke bygge Windows-pakker på egen hånd |
| Å kjøre appen som netttjeneste | ❌ | Appen er lokal av sikkerhets- og ikke-kommersiell design — ingen backend, ingen bildeopplasting |

## Hva som skjer når VPS-en er klar

1. Agenten får tilgang til VPS-en (git-tilgang/SSH) → `just check` kjøres der,
   Rust-kjernen blir kompilert og 239–252 kjernetester + alle frontend-tester
   blir grønne **ekte** (idag kun verifisert for frontenden i sandkassen).
2. `list_albums`-kommandoen i Rust-kjernen kan implementeres (queued i
   statuslogen), og albumnavnet i regeleditoren blir ekte.
3. Demoen kan selvtjenes på din egen server i stedet for — eller i tillegg til — Vercel.
