// Kjører vi i selve appen (Tauri) eller i en nettleser (nettsiden rydd.kolakowski.no, dev-server)? Samme sjekk som createBridge().
export function isDesktopApp(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}
