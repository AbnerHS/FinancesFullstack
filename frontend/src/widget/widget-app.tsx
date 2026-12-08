import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Eye, Plus, RefreshCw } from "lucide-react"
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react"

import { HeaderPlanSelect } from "@/components/header-plan-select.tsx"
import { useDashboardStore } from "@/features/finance/dashboard-store.ts"
import { useDashboard, type PeriodPanel } from "@/features/finance/hooks.ts"
import { MonthCarousel } from "@/features/finance/month-carousel.tsx"
import { MonthPickerDialog } from "@/features/finance/month-picker.tsx"
import { MonthSummary } from "@/features/finance/month-summary.tsx"
import {
  TransactionsWorkspace,
  TransactionsWorkspaceSkeleton,
} from "@/features/finance/transactions-workspace.tsx"
import type { AuthUser } from "@/features/auth/types.ts"
import { http } from "@/lib/api/http.ts"
import { getErrorMessage } from "@/lib/errors.ts"
import { useAuthStore } from "@/stores/auth-store.ts"
import type { WidgetParams } from "@/widget/params.ts"

const REFRESH_MS = 5 * 60 * 1000

/**
 * Quem é o dono do token (os hooks do dashboard leem o usuário do auth store) e o escopo, que o
 * servidor manda em cada resposta. O token já foi ligado ao `http` em main.tsx.
 */
function useTokenSession(token: string) {
  const [readOnly, setReadOnly] = useState(false)

  useEffect(() => {
    const interceptor = http.interceptors.response.use((response) => {
      const scope = response.headers["x-token-scope"]
      if (scope) setReadOnly(scope === "READ")
      return response
    })
    return () => http.interceptors.response.eject(interceptor)
  }, [])

  const me = useQuery({
    queryKey: ["widget-me", token],
    enabled: Boolean(token),
    retry: false,
    queryFn: async () => {
      const { data } = await http.get<AuthUser>("/users/me")
      useAuthStore.setState({ user: data, accessToken: null })
      return data
    },
  })

  return { me, readOnly }
}

export function WidgetApp({ params }: { params: WidgetParams }) {
  const { me, readOnly } = useTokenSession(params.token)

  if (!params.token) {
    return (
      <Message title="Falta o token">
        Abra esta página com <code className="text-primary">#token=fin_pat_…</code> no fim do
        endereço. Crie o token no app, em Perfil → Tokens de acesso.
      </Message>
    )
  }
  if (me.isError) {
    const status = (me.error as { response?: { status?: number } }).response?.status
    return (
      <Message title="Não deu para entrar">
        {status === 401
          ? "Token inválido ou revogado. Crie outro no app, em Perfil → Tokens de acesso."
          : getErrorMessage(me.error, "Sem conexão com o servidor.")}
      </Message>
    )
  }
  if (!me.data) {
    return <Message title="Carregando…" />
  }
  return <WidgetDashboard planId={params.planId} readOnly={readOnly} />
}

function WidgetDashboard({ planId, readOnly }: { planId: string | null; readOnly: boolean }) {
  const queryClient = useQueryClient()
  const {
    plans,
    plansLoading,
    setSelectedPlanId,
    activePeriod,
    setSelectedMonthId,
    goToCurrentMonth,
    periodPanels,
    creditCards,
    transactionCategories,
    responsibleOptions,
    monthSummaries,
  } = useDashboard()
  const requestComposer = useDashboardStore((state) => state.requestComposer)
  const [monthPickerOpen, setMonthPickerOpen] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  // Plano pedido no endereço (&plan=...), uma vez, quando os planos chegam.
  const [planApplied, setPlanApplied] = useState(false)
  useEffect(() => {
    if (planApplied || !planId || plans.length === 0) return
    if (plans.some((plan) => plan.id === planId)) setSelectedPlanId(planId)
    setPlanApplied(true)
  }, [planApplied, planId, plans, setSelectedPlanId])

  const refresh = useCallback(async () => {
    setRefreshing(true)
    try {
      await queryClient.invalidateQueries()
    } finally {
      setRefreshing(false)
    }
  }, [queryClient])

  // Painel sempre ligado: atualiza sozinho e ao voltar a ficar visível.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void queryClient.invalidateQueries()
    }
    const timer = window.setInterval(onVisible, REFRESH_MS)
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [queryClient])

  const workspaceShared = useMemo(
    () => ({ creditCards, transactionCategories, responsibleOptions }),
    [creditCards, transactionCategories, responsibleOptions]
  )
  const renderPanel = useCallback(
    (panel: PeriodPanel, near: boolean) =>
      near && !panel.transactionsLoading && !panel.invoicesLoading ? (
        <TransactionsWorkspace panel={panel} shared={workspaceShared} />
      ) : (
        <TransactionsWorkspaceSkeleton label={panel.label} />
      ),
    [workspaceShared]
  )
  const activePanel = periodPanels.find((panel) => panel.period.id === activePeriod?.id) ?? null
  const monthsWithData = useMemo(
    () => monthSummaries.map((summary) => summary.month),
    [monthSummaries]
  )

  return (
    <div className="min-h-svh">
      <header className="sticky top-0 z-20 border-b border-border/80 bg-background/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-3 py-2 sm:px-4">
          <h1 className="truncate font-serif text-xl font-semibold text-foreground">Finances</h1>
          <div className="flex min-w-0 items-center gap-1">
            <HeaderPlanSelect />
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={refreshing}
              className="flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-secondary hover:text-foreground"
              aria-label="Atualizar"
              title="Atualizar"
            >
              <RefreshCw size={16} className={refreshing ? "animate-spin" : undefined} />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-4 px-3 pt-4 pb-24 sm:px-4">
        {readOnly ? (
          <p className="flex items-center gap-2 rounded-2xl border border-border bg-secondary/60 px-4 py-2 text-sm text-muted-foreground">
            <Eye size={15} className="shrink-0" aria-hidden="true" />
            Token só de leitura: para lançar e editar por aqui, crie um com “Ler e lançar”.
          </p>
        ) : null}

        {plansLoading ? (
          <Message title="Carregando…" />
        ) : plans.length === 0 ? (
          <Message title="Nenhum plano">Crie um plano no app para usar o widget.</Message>
        ) : (
          <MonthCarousel
            panels={periodPanels}
            activeId={activePeriod?.id ?? null}
            onActiveIdChange={setSelectedMonthId}
            renderPanel={renderPanel}
            header={
              <div className="space-y-4 pb-3">
                <MonthSummary
                  compact
                  panel={activePanel}
                  responsibleFilter=""
                  onGoToCurrentMonth={goToCurrentMonth}
                  onOpenMonthPicker={() => setMonthPickerOpen(true)}
                />
                <h3 className="font-serif text-2xl font-semibold text-foreground">Transações</h3>
              </div>
            }
          />
        )}
      </main>

      {/* No celular o app cria transação pela barra inferior; aqui, por este botão. */}
      {!readOnly && activePanel ? (
        <button
          type="button"
          onClick={requestComposer}
          className="app-button-primary fixed right-4 bottom-4 z-30 size-14 rounded-2xl p-0 sm:hidden"
          aria-label="Nova transação"
        >
          <Plus size={24} />
        </button>
      ) : null}

      {activePeriod ? (
        <MonthPickerDialog
          open={monthPickerOpen}
          value={activePeriod.id}
          monthsWithData={monthsWithData}
          onSelect={setSelectedMonthId}
          onClose={() => setMonthPickerOpen(false)}
        />
      ) : null}
    </div>
  )
}

function Message({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-[60svh] items-center justify-center p-6">
      <div className="app-panel max-w-md text-center">
        <p className="font-serif text-xl font-semibold text-foreground">{title}</p>
        {children ? <p className="mt-2 text-sm text-muted-foreground">{children}</p> : null}
      </div>
    </div>
  )
}
