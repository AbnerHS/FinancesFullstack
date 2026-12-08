import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { QueryClientProvider } from "@tanstack/react-query"

import "../index.css"
import { ThemeProvider } from "@/components/theme-provider.tsx"
import { setApiToken } from "@/lib/api/http.ts"
import { queryClient } from "@/lib/query-client.ts"
import { useAuthStore } from "@/stores/auth-store.ts"
import { readWidgetParams } from "@/widget/params.ts"
import { WidgetApp } from "@/widget/widget-app.tsx"

/**
 * Widget de painel (/widget#token=fin_pat_...): o dashboard do app (resumo do mês, faturas e
 * painel de transações) para telas de mesa como o PhoneBox ou um tablet num suporte. Autentica com
 * um token pessoal em vez da sessão; ver widget-app.tsx.
 */
const params = readWidgetParams(window.location.hash)

// Antes de qualquer consulta: o `http` manda o token pessoal, e o auth store para de gravar no
// navegador (no mesmo navegador do app, a sessão de verdade fica intacta).
useAuthStore.persist.setOptions({
  storage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
})
useAuthStore.setState({ accessToken: null, user: null })
setApiToken(params.token || null)
// Trocar o token ou o plano no endereço só muda o fragmento, sem recarregar: recarrega aqui.
window.addEventListener("hashchange", () => window.location.reload())

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      {/* Chave própria: o tema do widget não muda o do app no mesmo navegador. */}
      <ThemeProvider defaultTheme={params.theme} storageKey="widget-theme">
        <WidgetApp params={params} />
      </ThemeProvider>
    </QueryClientProvider>
  </StrictMode>
)
