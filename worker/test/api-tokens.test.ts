import { describe, expect, it } from "vitest"
import { addMonthsToYearMonth, currentDate, currentYearMonth } from "../src/lib/dates.ts"
import { api, as, createPlan, createUser, json, type TestUser } from "./helpers.ts"

/** Cliente autenticado com um token pessoal em vez do access token. */
const withToken = (user: TestUser, token: string) => as({ ...user, token })

async function createToken(user: TestUser, scope: "READ" | "WRITE", name = "Widget") {
  return json<{ id: string; token: string; prefix: string; scope: string }>(
    as(user).post("/users/me/api-tokens", { name, scope }),
    201,
  )
}

describe("tokens pessoais", () => {
  it("cria (valor só na criação), lista sem o valor e revoga", async () => {
    const user = await createUser()
    const created = await createToken(user, "READ")
    expect(created.token).toMatch(/^fin_pat_[A-Za-z0-9_-]{43}$/)
    expect(created.token.startsWith(created.prefix)).toBe(true)

    const list = await json(as(user).get("/users/me/api-tokens"))
    expect(list._embedded.apiTokens).toHaveLength(1)
    expect(list._embedded.apiTokens[0]).toMatchObject({ id: created.id, name: "Widget", scope: "READ", lastUsedAt: null })
    expect(list._embedded.apiTokens[0].token).toBeUndefined()

    // O uso registra lastUsedAt.
    await json(withToken(user, created.token).get("/users/me"))
    const used = await json(as(user).get("/users/me/api-tokens"))
    expect(used._embedded.apiTokens[0].lastUsedAt).not.toBeNull()

    expect((await as(user).delete(`/users/me/api-tokens/${created.id}`)).status).toBe(204)
    expect((await withToken(user, created.token).get("/users/me")).status).toBe(401)
    expect((await as(user).delete(`/users/me/api-tokens/${created.id}`)).status).toBe(404)
  })

  it("valida nome e escopo; outro usuário não revoga", async () => {
    const user = await createUser()
    expect((await as(user).post("/users/me/api-tokens", { name: " ", scope: "READ" })).status).toBe(400)
    expect((await as(user).post("/users/me/api-tokens", { name: "X", scope: "ADMIN" })).status).toBe(400)

    const created = await createToken(user, "WRITE")
    const other = await createUser()
    expect((await as(other).delete(`/users/me/api-tokens/${created.id}`)).status).toBe(404)
  })

  it("READ lê, mas não escreve", async () => {
    const user = await createUser()
    const plan = await createPlan(user)
    const { token } = await createToken(user, "READ")
    const client = withToken(user, token)

    const plans = await client.get("/users/me/plans")
    expect(plans.headers.get("X-Token-Scope")).toBe("READ")
    expect((await json(plans))._embedded.plans).toHaveLength(1)
    // Sessão do app não recebe o cabeçalho.
    expect((await as(user).get("/users/me/plans")).headers.get("X-Token-Scope")).toBeNull()
    const res = await client.post("/transactions", {
      planId: plan.id,
      description: "Café",
      amount: 10,
      type: "EXPENSE",
      referenceDate: currentDate(),
    })
    expect(res.status).toBe(403)
  })

  it("WRITE lança transações, mas não mexe na conta", async () => {
    const user = await createUser()
    const plan = await createPlan(user)
    const { token } = await createToken(user, "WRITE")
    const client = withToken(user, token)

    await json(
      client.post("/transactions", {
        planId: plan.id,
        description: "Café",
        amount: 10,
        type: "EXPENSE",
        referenceDate: currentDate(),
      }),
      201,
    )
    expect((await client.get("/users/me/api-tokens")).status).toBe(403)
    expect((await client.post("/users/me/api-tokens", { name: "Outro", scope: "WRITE" })).status).toBe(403)
    expect((await client.patch("/users/me", { name: "X", email: user.email })).status).toBe(403)
    expect((await client.put("/users/me/password", { currentPassword: "x", newPassword: "123456" })).status).toBe(403)
  })

  it("token desconhecido é 401", async () => {
    const res = await api("/users/me", { headers: { Authorization: "Bearer fin_pat_naoexiste" } })
    expect(res.status).toBe(401)
  })
})

describe("resumo do mês (overview)", () => {
  it("segue a conta do dashboard: despesas fora da fatura + faturas + o que falta das previsões", async () => {
    const user = await createUser()
    const plan = await createPlan(user)
    const month = currentYearMonth()
    const day = (d: number) => `${month}-${String(d).padStart(2, "0")}`
    const tx = (body: Record<string, unknown>) =>
      json(as(user).post("/transactions", { planId: plan.id, referenceDate: day(1), ...body }), 201)

    await tx({ description: "Salário", amount: 5000, type: "REVENUE" })
    await tx({ description: "Aluguel", amount: 1500, type: "EXPENSE", dueDate: day(28), paymentStatus: "PENDING" })
    await tx({ description: "Luz", amount: 200, type: "EXPENSE", dueDate: day(28), paymentStatus: "PAID", paymentDate: day(2) })
    await tx({ description: "Mercado", amount: 300, type: "EXPENSE", category: { name: "Mercado" } })

    const card = await json<{ id: string }>(as(user).post("/credit-cards", { name: "Nubank", userId: user.id }), 201)
    const invoice = await json<{ id: string }>(
      as(user).post("/credit-card-invoices", {
        planId: plan.id,
        creditCardId: card.id,
        referenceMonth: month,
        amount: 800,
        dueDate: day(28),
      }),
      201,
    )
    // Compra no cartão já está dentro da fatura: não soma de novo.
    await tx({ description: "Tênis", amount: 400, type: "EXPENSE", creditCardInvoiceId: invoice.id, isClearedByInvoice: true })
    // Previsão de mercado R$ 500 com R$ 300 gastos: faltam R$ 200 (mês aberto).
    await json(
      as(user).post(`/plans/${plan.id}/forecasts`, { category: { name: "Mercado" }, amount: 500, startMonth: month }),
      201,
    )

    const overview = await json(as(user).get(`/plans/${plan.id}/overview?month=${month}`))
    expect(overview).toMatchObject({
      plan: { id: plan.id, name: "Casa" },
      month,
      incomes: 5000,
      invoicesTotal: 800,
      forecastPending: 200,
      // 1500 + 200 + 300 + 800 + 200
      expenses: 3000,
      balance: 2000,
    })
    expect(overview.bills.map((b: { description: string }) => b.description)).toEqual(["Aluguel", "Fatura Nubank"])
    expect(overview.billsPendingTotal).toBe(2300)
    expect(overview.recent).toHaveLength(5)
    expect(overview.recent[0].description).toBe("Tênis")

    // Sem `month`, o mês atual.
    expect((await json(as(user).get(`/plans/${plan.id}/overview`))).month).toBe(month)
  })

  it("mês fechado não conta previsão; valida mês e acesso", async () => {
    const user = await createUser()
    const plan = await createPlan(user)
    const past = addMonthsToYearMonth(currentYearMonth(), -1)
    await json(
      as(user).post(`/plans/${plan.id}/forecasts`, { category: { name: "Lazer" }, amount: 300, startMonth: past }),
      201,
    )
    const overview = await json(as(user).get(`/plans/${plan.id}/overview?month=${past}`))
    expect(overview).toMatchObject({ forecastPending: 0, expenses: 0, balance: 0, bills: [] })

    expect((await as(user).get(`/plans/${plan.id}/overview?month=2026-13`)).status).toBe(400)
    const stranger = await createUser()
    expect((await as(stranger).get(`/plans/${plan.id}/overview`)).status).toBe(403)
  })
})
