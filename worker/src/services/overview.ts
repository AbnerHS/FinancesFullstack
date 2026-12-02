import type { Database } from "../db/client.ts"
import type { User } from "../db/schema.ts"
import { addMonthsToYearMonth, currentDate, dayOfMonth, monthBounds } from "../lib/dates.ts"
import { requirePlanAccess } from "./access.ts"
import * as forecasts from "./forecasts.ts"
import * as invoices from "./invoices.ts"
import * as subscriptions from "./subscriptions.ts"
import * as transactions from "./transactions.ts"

// Resumo de um mês numa resposta só, para clientes leves (widget do desktop). Segue as regras do
// resumo do dashboard (frontend/src/features/finance/utils.ts: calculateStats, buildForecastMonth
// e as contas a pagar de month-summary.tsx): ao mudar uma, mude a outra.

const RECENT_LIMIT = 5

type Forecast = Awaited<ReturnType<typeof forecasts.list>>[number]

const round = (value: number) => Math.round(value * 100) / 100

/** Valor previsto no mês (o último `fromMonth` até o mês), ou null fora da vigência. */
function forecastAmountFor(forecast: Forecast, month: string) {
  if (month < forecast.startMonth) return null
  if (forecast.endMonth && month > forecast.endMonth) return null
  const entry = [...forecast.amounts].reverse().find((amount) => amount.fromMonth <= month)
  return entry?.amount ?? forecast.amounts[0]?.amount ?? null
}

export type Bill = {
  kind: "TRANSACTION" | "INVOICE" | "FORECAST"
  id: string
  description: string
  amount: number
  dueDate: string
  overdue: boolean
}

export async function monthOverview(db: Database, user: User, planId: string, month: string) {
  const plan = await requirePlanAccess(db, planId, user)
  await subscriptions.ensureGenerated(db, planId, month)

  const previousMonth = addMonthsToYearMonth(month, -1)
  const [monthTransactions, invoiceList, forecastList] = await Promise.all([
    transactions.listByPlan(db, user, planId, { range: monthBounds(month) }),
    invoices.listByPlan(db, user, planId, { from: previousMonth, to: month }),
    forecasts.list(db, user, planId),
  ])
  const monthInvoices = invoiceList.filter((invoice) => invoice.referenceMonth === month)

  const today = currentDate()
  const open = month >= today.slice(0, 7)

  // Previsto × real: enquanto o mês não fecha, o que falta para a previsão conta como gasto.
  const forecastItems = forecastList.flatMap((forecast) => {
    const planned = forecastAmountFor(forecast, month)
    if (planned == null) return []
    const actual = monthTransactions
      .filter((t) => t.type === "EXPENSE" && t.category?.id === forecast.category.id)
      .reduce((total, t) => total + t.amount, 0)
    return [
      {
        forecast,
        actual,
        pending: open ? Math.max(0, planned - actual) : 0,
        dueDate: forecast.dueDay ? dayOfMonth(month, forecast.dueDay) : null,
      },
    ]
  })
  const forecastPending = forecastItems.reduce((total, item) => total + item.pending, 0)

  const incomes = monthTransactions
    .filter((t) => t.type === "REVENUE")
    .reduce((total, t) => total + t.amount, 0)
  const invoicesTotal = monthInvoices.reduce((total, invoice) => total + (invoice.amount ?? 0), 0)
  const expenses =
    monthTransactions
      .filter((t) => t.type === "EXPENSE" && !t.isClearedByInvoice)
      .reduce((total, t) => total + t.amount, 0) +
    invoicesTotal +
    forecastPending

  // Contas a pagar com vencimento no mês: despesas, faturas (a de um mês costuma vencer no
  // seguinte) e previsões com vencimento ainda sem a conta real lançada.
  const bill = (b: Omit<Bill, "overdue">): Bill => ({ ...b, amount: round(b.amount), overdue: b.dueDate < today })
  const bills: Bill[] = [
    ...monthTransactions
      .filter((t) => t.type === "EXPENSE" && t.dueDate?.startsWith(month) && t.paymentStatus !== "PAID")
      .map((t) => bill({ kind: "TRANSACTION", id: t.id, description: t.description ?? "", amount: t.amount, dueDate: t.dueDate! })),
    ...invoiceList
      .filter((invoice) => invoice.dueDate?.startsWith(month) && invoice.paymentStatus !== "PAID")
      .map((invoice) =>
        bill({
          kind: "INVOICE",
          id: invoice.id,
          description: `Fatura ${invoice.creditCardName || "Cartão"}`,
          amount: invoice.amount ?? 0,
          dueDate: invoice.dueDate!,
        }),
      ),
    ...forecastItems
      .filter((item) => item.dueDate && item.actual === 0 && item.pending > 0)
      .map((item) =>
        bill({
          kind: "FORECAST",
          id: item.forecast.id,
          description: `${item.forecast.category.name || "Sem categoria"} (prevista)`,
          amount: item.pending,
          dueDate: item.dueDate!,
        }),
      ),
  ].sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.description.localeCompare(b.description))

  const recent = [...monthTransactions]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, RECENT_LIMIT)
    .map((t) => ({
      id: t.id,
      description: t.description,
      amount: t.amount,
      type: t.type,
      referenceDate: t.referenceDate,
      category: t.category?.name ?? null,
      categoryId: t.category?.id ?? null,
    }))

  return {
    plan: { id: plan.id, name: plan.name },
    month,
    today,
    incomes: round(incomes),
    expenses: round(expenses),
    balance: round(incomes - expenses),
    invoicesTotal: round(invoicesTotal),
    forecastPending: round(forecastPending),
    bills,
    billsPendingTotal: round(bills.reduce((total, b) => total + b.amount, 0)),
    recent,
  }
}
