# Endringslogg

Alle merkbare endringer i Fjell skrives her. Formatet følger [Keep a Changelog](https://keepachangelog.com/no/1.1.0/), versjonene følger [SemVer](https://semver.org/lang/nb/) (`0.y.z` til 1.0; se `docs/RELEASE.md` del 5). Teksten er for brukere og testere: hva appen gjør, ingen «sendt til server»-språk, for Fjell sender ingenting.

Utgivelsesworkflowen (`.github/workflows/release.yml`) henter utdraget til GitHub Release fra seksjonen som heter som versjonen, ellers fra `[Ikke utgitt]`. Prosess: `docs/RELEASE-PROSESS.md`.

## [Ikke utgitt]

Status per 2026-12-05 (agentgraf, runde 1): alt som kan kjøres i miljøet er målt grønt; Windows-verifisering og ekte kalibrering kjøres når eksterne ressurser er tilgjengelige. Se `docs/agent-graph/status.md`.

### Endret
- **Riktig forklaring over like bilder.** Det sto «Identiske filer» også over bilder som bare ligner. Nå står det at filene er forskjellige, og at du bør sammenligne før du velger.
- **Ryddigere Innstillinger.** «Oppdateringer» står som overskrift én gang, ikke to, og språkvalget får plass på én linje på mobil.
- **Mappebeskyttelse gjelder uansett store og små bokstaver.** Beskytter du `C:\bilder`, er også `C:\Bilder` beskyttet, slik Windows selv ser på mapper. Det gjelder Æ, Ø og Å også. Før kunne en annen skrivemåte gi en mappe uten beskyttelse.
- **Internt: oppdateringstesten på Windows finner Innstillinger igjen.** Testen lette etter én overskrift som heter «Oppdateringer», men skjermen har to etter ombyggingen. Appen er uendret.
- **Varmere mørkt tema.** Mørke flater går fra kald blågrå til varm brungrå, i samme familie som det lyse temaet. Teksten oppfyller fortsatt kravene til kontrast, og flaten bak bilder er fortsatt nøytral.
- **Sorter søketreff.** Over treffene i Søk velger du nyeste, eldste eller største først. Valget blir stående når du nullstiller søket.
- **Tilbakelenkene er lettere å treffe.** Trykkflaten øverst på hver skjerm er like høy som en knapp.
- **Riktig tekst før første skanning.** Er mappen allerede valgt, ber Hjem deg starte skanningen, ikke velge mappe en gang til.
- **Kortere Innstillinger.** Terskelverdiene, diagnoserapporten og rådene om ny PC er foldet sammen og åpnes når du trenger dem. Det som gjelder personvern, skyanalyse og sletting står fortsatt synlig, og diagnoserapporten vises alltid før den kan lagres.
- **Bedre avslutning på Rask opprydding.** Når bunken er tom, ser du hvor mye du flyttet til papirkurven, og du kan gå rett dit eller til Hjem. Var det ingenting å gå gjennom, sier skjermen det.
- **Innstillingene tar mindre plass.** Navn og valg står på samme linje, og valgene har kortere navn: «Færre», «Normal» og «Flere» for forslag, og bare tallet for papirkurvfristen i dager.
- **Ryddigere Papirkurv.** Antall og størrelse står én gang, over listen. En tom papirkurv forklarer at bildene kan gjenopprettes og blir liggende til du tømmer den selv.
- **Hver kategori har sin egen farge i lagringsstolpen på Hjem.** Før delte seks kategorier på fire farger. Fargene er valgt så naboer kan skilles også ved vanlig fargeblindhet.
- **Lagringskartet er foldet sammen.** Velg «Største mapper» nederst i Oversikt for å se kartet og listen. Tallene i Oversikt står dessuten to i bredden på mobil.
- **Kortere Hjem uten gjentakelser.** Tallene per kategori står ett sted, på bildekortene, og ikke en gang til i Oversikt. På mobil og i små vinduer står kortene to i bredden.
- **Fra søketreff til Gjennomgang.** Er et treff merket som duplikat, uskarpt, skjermbilde eller del av en serie, går «Se i Gjennomgang» i stor visning rett til gruppen, serien eller kategorien.
- **Søketreff kan åpnes i stor visning.** Velg et treff for å se bildet stort med filnavn, mappe, dato, størrelse og oppløsning, og bla til forrige og neste treff. Fra Søk kan du fortsatt bare se på bildene.
- **Bildene kommer først i gruppevisningen på mobil og i små vinduer.** Listen over de andre gruppene står nå nederst, så du slipper å rulle forbi den. I brede vinduer står den til venstre som før.
- **Kategorivalgene i Gjennomgang tar mindre plass.** På PC står de på én rad i vanlige vindusbredder. På mobil og i små vinduer står de på to rader i stedet for fire, og alle er synlige samtidig.
- **Gruppevisningen bruker brede skjermer.** På en skjerm med 1920 punkters bredde er bildene nesten dobbelt så store som før, og knappene nederst følger kantene på innholdet.
- **Merkene i gruppevisningen dekker ikke lenger bildet.** Nummer, «Beste» og «Beholdes» eller «Flyttes til papirkurv» står nå under hvert bilde.
- **Internt: raskere tester av skallet.** Bildedekoding og kjernen optimaliseres nå også i testbygg, så testene ikke lenger går ut på tid på GitHub. Appen er uendret.
- **Større bilder i gruppevisningen på PC.** Bildene bruker hele bredden, og detaljene står under dem i vanlige vindusbredder. Stående bilder får høyere flate. På 1280 punkters bredde er liggende bilder omtrent dobbelt så store som før. I svært brede vinduer står detaljene fortsatt ved siden av. Se `docs/design/V2.md`.
- **Nettsiden sier at den er en demo.** Et lite «Demo»-merke ved navnet og en melding på Hjem og ved oppstart forteller at bildene og tallene er eksempler. Selve appen på PC-en er uendret.
- **Rask opprydding uten rulling på mobil og i små vinduer.** «Behold», «Papirkurv» og «Hopp over» er alltid synlige nederst i vinduet. Bildet blir litt lavere når kortet også har en forklaring, så alt får plass. Se `docs/design/RYDD.md`.
- **Rettet: luft rundt kommaet i store tall.** Størrelser på Hjem og i Gjennomgang vises nå som «5,7 MB», ikke «5 , 7 MB». Tall i lister og kolonner er uendret.
- **Lavere topp i smale vinduer.** Merket og knappene står på én rad og de fem menyvalgene på raden under, med ikon over teksten. Toppen blir omtrent halvparten så høy på mobil, i små vinduer og ved høy skalering. Sidemenyen i brede vinduer er uendret. Se `docs/design/RYDD.md`.
- **Dokumentasjonen om oppdateringssjekken er rettet.** Prosjektreglene, README, sikkerhets- og personverndokumentene sa at sjekken ved oppstart er av som standard. Den har vært på som standard siden 13. desember 2026, og du kan slå den av i Innstillinger. Dokumentasjonen nevner nå også den valgfrie skyanalysen i Søk, som er av som standard, sammen med oppdateringssjekken. Appen er ikke endret.
- **Detaljpanelet i gruppevisningen viser filnavn, mappe, dato og oppløsning.** Opplysningene hentes fra indeksen på maskinen din og vises bare i appen; ingenting sendes noe sted. Se `docs/design/RYDD.md`.
- **Gjennomgang har kategorivalg og viser én gruppe om gangen med tydelige merker.** Øverst i Gjennomgang velger du kategori (med antall). I en gruppe ser du «Gruppe n av N», fremdrift og et merke på hvert bilde: «Beholdes» eller «Flyttes til papirkurv». Du kan bytte per bilde, bruke anbefalingen på nytt, hoppe over gruppen eller gå videre til neste. Ingenting flyttes før du bekrefter, og alt kan angres. Se `docs/design/RYDD.md`.
- **Ny palett, skrift og merke (lys tema).** Varm papirbakgrunn med fjordgrønn aksent, Schibsted Grotesk til overskrifter og store tall, og et nytt merke med to fjelltopper (også appikonet). Mørkt tema er uendret. Se `docs/design/RYDD.md`.
- **Rettet: samtykkedialogen for søk med vanlig språk kunne avbrytes av seg selv.** Åpnet du «På» rett etter «Avbryt», kunne den forsinkede lukkehendelsen fra den forrige dialogen avbryte den nye. Det ga også en tilfeldig feil i `e2e/smartsok.spec.ts` i CI.
- **Nytt navn i appen: Rydd.** Alle synlige tekster sier «Rydd» i stedet for «Fjell». Installasjonsprogram, produktnavn i skallet og karantenemappen heter fortsatt Fjell; se `docs/design/RYDD.md`.
- **Oppdateringssjekk ved oppstart er på som standard.** Appen sier fra på Hjem når det finnes en nyere versjon; den installerer aldri av seg selv. Et valg du allerede har lagret beholdes, og du kan slå det av i Innstillinger. Se `docs/PERSONVERN.md`.
- **Knappen «Installer på PC» på nettsiden.** Vises bare i nettleseren og laster ned siste Windows-installasjon (`Rydd-setup.exe`).
- **Enklere navigasjon.** Menyen har fem valg (Hjem, Gjennomgang, Søk, Papirkurv, Innstillinger). Personer og Regler åpnes fra Innstillinger, som nå har en hoppmeny og fem seksjoner. Gamle lenker virker fortsatt.

### Lagt til
- **Gratis og ikke-kommersiell linje (M0/Phase 0).** MIT-lisens, ingen betalingsvegger eller annonser, og dokumentasjon som reflecterer dette (README, VEIKART, RELEASE, CHANGELOG).
- **Agentgraf og gjennomføringsplan.** `docs/FULLVERDIG-PLAN.md` (hvem gør hva, $0-budsjett, akseptkriterier) og `docs/agent-graph/AGENT-GRAF.md` (autonom agent-organisasjon med beslutningsprotokoll: alle valg tas iht planen, uten stopp). Status og beslutningslogg følger i `docs/agent-graph/`.
- **Flere bibliotekmapper i Hjem.** Viser alle bibliotekets mapper (inkl. eksterne disker og nettverksstasjoner), legge til og fjerne med bekreftelse; første mappe beskyttes. Mapper som er skyspeilede advares.
- **Albumnavn i regeleditor.** Regelvillkoren «i album» viser albumnavnet når det finnes; til kjernen lever albumliste viser appen generisk tekst (safe default, ingen feil).
- **`list_albums` i Rust-kjernen.** Albumlisten levers fra lager (sortering per id), shell og Tauri-kommando til frontend — albumnavnet i regeleditoren er nå ekte data, ikke mock.
- **Signeringsplan (SignPath Foundation).** Beta-utgivelsesworkflowen har et SignPath-trinn, av som standard inntil søknaden er godkjent; usignert er plan-fallback med dokumentert SmartScreen-behandlelse.
- `SECURITY.md` med ansvarlighetslinjer og sikkerhetsrapportering.

Status per 2026-11-12 (MVP-PLAN 4b): alt er målt på Linux. Windows-koden og selve appen er ikke kjørt på Windows ennå; se «Kjent» nederst.

### Lagt til

- **Fundament (M0).** Repo-skjelett, CI med fmt, clippy og tester, lagsjekk (`check-layers`) som feiler på bevisst brudd, og `cargo deny` på kjernen.
- **Bibliotek og testdata (M1).** Deterministisk testkorpus med manifest, databasemigrering som gir lik struktur fra tom og fra forrige versjon, og en test som beviser at originalfiler ikke endres.
- **Gjenkjenning (M2).** Eksakte duplikater, visuelt like bilder (hash), uskarphet og skjermbilder, med en begrunnelse per forslag. Kjernen bruker omtrent 0,4 ms per bilde.
- **Trygg sletting (M3).** Alt går via appens Papirkurv (30 dager, kan endres), alt kan angres, og ingenting kan permanent slettes uten bekreftelse. Avgjørelser og angring tok under 2 ms (p95) på 50 000 rader.
- **Skanning og kommandolinje (M4).** Skanning av en mappe med fremdrift, inkrementell skanning, og CLI for skann, handling, angre og tømming. 10 000 bilder skannes på ca. 4 sekunder.
- **Windows-adapter og skall (M5).** Filsystemadapter for Windows (kode, bare type-sjekket mot Windows) med Papirkurv (IFileOperation), stasjoner, lange stier og UNC; karantenemappe med manifest og avstemming; Tauri-skall som kaller kjernen (skallets Tauri-del er ikke kompilert ennå).
- **Grensesnitt (M6).** Designsystem med tre temaer (lys, mørk, høykontrast) der alle 81 fargepar består WCAG AA, og felles komponenter.
- **Skjermer (M7).** Velkomst, Hjem, gjennomgang av grupper, kortmodus, Papirkurv. Norsk bokmål og engelsk. Tastatur, mus og knapp gir samme resultat. Handling til skjerm tok ca. 15 ms (p95, i testmiljø uten Tauri).
- **Tilgjengelighet og herding (M8).** Automatiske tester for høykontrast, redusert bevegelse, skalering 100/150/200 % og lang tekst (pseudo-språk); axe gir 0 brudd i lys/mørk × bred/smal. Windows-installasjonsprogram (NSIS, per bruker, uten administrator). Dokumentene `BETA.md`, `RELEASE.md`, `PERSONVERN.md` og `THIRD_PARTY.md`.
- Utgivelsesoppsett: workflow for utkast til GitHub Release med sjekksum, valgfri signering, og `docs/RELEASE-PROSESS.md`.

### Endret

- Plattform for MVP er Windows-PC (Windows 10/11, Tauri 2); iPhone og Android kommer etter MVP (beslutning 2026-11-11).
- Originalfilers innhold endres aldri, men filer flyttes til appens karantenemappe og kan angres. «Tøm» sender til Windows Papirkurv som standard.
- Duplikater forhåndsmerkes (alt unntatt det som beholdes). Beskyttede bilder forhåndsmerkes aldri.
- Nynorsk utsatt til etter MVP (stub med fallback til bokmål).

### Kjent

- Ikke kjørt på Windows: Papirkurv, lange stier, UNC, stasjoner, NSIS-installasjon og selve Tauri-appen. Narrator og NVDA er ikke prøvd; `BETA.md` er uutfylt.
- Uskarphetsalgoritmen: recall for visuelle duplikater med uskarpe varianter er 0,891 (mål 0,90) og er bare testet på syntetiske bilder. `ALGO_VER` er ikke frosset, så eldre indekser kan ha utdaterte uskarphetsverdier.
- Biblioteket har én mappe; «Legg til mappe» erstatter forrige. Mappevelger er ikke koblet (stien skrives inn). «Pause» avbryter og starter på nytt. Ingen miniatyrer i Papirkurv.
- Ett åpent tilgjengelighetsfunn: statusmelding i gjennomgang settes inn med ferdig tekst (`aria.spec.ts`, forventet feil).
- Ikke signert: SmartScreen viser advarsel til signering er avklart (åpent spørsmål 11).
- Ytelsesmål (kald oppstart under 1,5 s, 10 000 bilder under 10 min, handling under 100 ms i ekte app) er ikke målt på Windows.
