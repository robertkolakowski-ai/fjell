# Deploy til Vercel (hobbyprosjekt)

Fjell er en **desktop-app** (Tauri + Rust-kjerne) som scanner bildene dine **lokalt på maskinen**.
Det er appen som er produktet, og den kan ikke kjøre på Vercel — den krever filesystemet,
Papirkurv-APIene og den Rust-kjernen.

Det som **kan** stå på Vercel, er **frontenden** (Svelte/Vite-grensesnittet). Den bygges til
ren statisk HTML/JS (~145 kB gzip) og kjører i nettleseren. I nettlesermodus faller appen
back til `MockBridge`: hele UI-en er brukerlig, men med mock-bibliotek (ingen virkelige bilder).
Det er en **interaktiv demonstrasjon av grensesnittet** — ikke den faktiske appen.

## Hva som skjer på Vercel

| Element | På Vercel (nettleser) | Lokalt / i desktop-appen |
|---|---|---|
| Hjem, dashboard, regler, Papirkurv, personer, serier | ✅ Alt med mock-data | ✅ Alt med ekte data |
| Skanning av lokale foldere | ❌ Mock-skanning | ✅ Ekte scan |
| Papirkurv, angre, tømming | ⚠️ Mock-handlinger | ✅ Ekte Windows Papirkurv |
| Udrullning (Tauri updater) | ❌ | ✅ |

## Slik gjør du det (gratis, hobby-tier)

1. Logg inn på [vercel.com](https://vercel.com) og importer repoet
   (`robertkolakowski-ai/fjell`).
2. `vercel.json` i reporot står for seg selv: build-kommando og utdata-katalog er satt,
   så «Deploy» kjører uten endringer.
3. Vercel free tier dekker et slikt statisk nettsted fullt ut — ingen kostnader,
   ingen betalingsvegger (passer hobby-/ikke-kommersiell linjen i `README.md`).

## Alternativt: nettleser-demo lokalt

```sh
cd desktop
npm install
npm run dev
```

Kobler til samme `MockBridge`-demo som Vercel-utgaven.
