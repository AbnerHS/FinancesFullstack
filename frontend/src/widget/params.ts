export type WidgetParams = {
  token: string
  /** Plano a abrir; sem ele, o último escolhido (ou o primeiro). */
  planId: string | null
  theme: "dark" | "light" | "system"
}

/** Lê `#token=...&plan=...&theme=light`. O fragmento não vai ao servidor nem em Referer. */
export function readWidgetParams(hash: string): WidgetParams {
  const params = new URLSearchParams(hash.replace(/^#/, ""))
  const theme = params.get("theme")
  return {
    token: (params.get("token") ?? "").trim(),
    planId: params.get("plan")?.trim() || null,
    theme: theme === "light" || theme === "system" ? theme : "dark",
  }
}
