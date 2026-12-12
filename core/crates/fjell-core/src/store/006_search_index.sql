-- Migrering 6: indeks for lokalt søk (docs/v1/SOK.md). Gjør «nyeste først» uten tekstfilter til en indeksskanning som stopper
-- tidlig (standardvisningen i Søk). Ingen data endres, ingen tabell skrives om.
CREATE INDEX idx_asset_state_created ON asset(state, created_at);
