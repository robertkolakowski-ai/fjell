# Polish-backlog (N5, Q-agent)

> Backlog for visuelle/UI-gjenfinning fra **Q** (kvalitetsbenchmark-agent). Q kjører
> kontinuerlig komparativ vurdering mot referanse-apper (Gemini 2 = polish,
> Duplicate Cleaner Pro = power-features, Czkawka = hastighet) og leggjer funn her
> med prioritet. **D** (design) lukker topp-innslagene før gate **G5** (best-in-class
> visuell/UI).

## Skrive-regler

- Ett innslag per rad: `[prioritet] skjerm/flyt: hva Q fant → foreslåt handling`.
- Prioritet: `P0` (settes før G5), `P1` (neste N5-runde), `P2` (nåværende utgivelse).
- Lukkede innslag markeres med `✅` og en kort notat om hvordan det ble løst.
- Q har **veto** mot sluppet av visuelle/UI-elementer som er under klassens beste —
  men sikkerhet/ytelse har høyere prioritet (AGENT-GRAF.md §11).
- Ingen juksing: forbedringer skal ikke svekke sikkerhet (N2), WCAG-nivå eller
  hastighet (N2/N4-ytelse).

## Status

**Ingen Q-funn innlagt ennå.** Q krever referanse-skjermbilder av Gemini 2,
Duplicate Cleaner Pro og Czkawka som ikke er tilgjengelige i dette miljøet.
Backlog-strukturen er opprettet såfunn kan logges når referansene er på plass —
plan-default: N5 fortsetter med BETA.md/struktur, og Q-funn fylles inn i neste runde.

## Innslag

_Inntég: start med `[P0] ...` når Q leverer funn._
