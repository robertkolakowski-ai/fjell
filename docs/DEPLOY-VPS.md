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

## Sammendrag

| Bruk av VPS | Mulig? | Verdi |
|---|---|---|
| Rust-byggmaskin (kjernen, skallet, tester) | ✅ | **Løser den største queuede posten** — hele Rust-kjernen blir bygget og verifisert |
| Selvetjent demo-vert (nginx/Caddy) | ✅ | Verdens enkleste distribusjon av UI-demoen, ingen tredjepart |
| Playwright e2e / axe på Linux-Chromium | ✅ | Grønn verifisering av grensenisjef |
| Windows-kjernen / Windows-installer | ⚠️ | Krever Windows (CI `windows-latest` eller ekte maskin); Linux-VPS kan ikke bygge Windows-pakker på egen hånd |
| Å kjøre appen som netttjeneste | ❌ | Appen er lokal av sikkerhets- og ikke-kommersiell design — ingen backend, ingen bildeopplasting |

## Hva som skjer når VPS-en er klar

1. Agenten får tilgang til VPS-en (git-tilgang/SSH) → `just check` kjøres der,
   Rust-kjernen blir kompilert og 239–252 kjernetester + alle frontend-tester
   blir grønne **ekte** (idag kun verifisert for frontenden i sandkassen).
2. `list_albums`-kommandoen i Rust-kjernen kan implementeres (queued i
   statuslogen), og albumnavnet i regeleditoren blir ekte.
3. Demoen kan selvtjenes på din egen server i stedet for — eller i tillegg til — Vercel.
