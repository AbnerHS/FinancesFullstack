import { and, desc, eq } from "drizzle-orm"
import type { Database } from "../db/client.ts"
import { type ApiToken, apiTokens, type User, users } from "../db/schema.ts"
import { badRequest, notFound } from "../lib/errors.ts"

// Tokens pessoais: `fin_pat_` + 32 bytes aleatórios em base64url. O banco guarda só o SHA-256; o
// valor completo é devolvido uma única vez, na criação.

export const TOKEN_PREFIX = "fin_pat_"
const MAX_TOKENS_PER_USER = 20
// lastUsedAt é só informativo: grava no máximo uma vez por hora para não escrever a cada leitura.
const LAST_USED_RESOLUTION_MS = 60 * 60 * 1000

export type ApiTokenScope = ApiToken["scope"]

export const isApiToken = (value: string) => value.startsWith(TOKEN_PREFIX)

function base64Url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "")
}

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("")
}

export const tokenModel = (token: ApiToken) => ({
  id: token.id,
  name: token.name,
  prefix: token.prefix,
  scope: token.scope,
  createdAt: token.createdAt,
  lastUsedAt: token.lastUsedAt,
})

export async function list(db: Database, user: User) {
  const rows = await db
    .select()
    .from(apiTokens)
    .where(eq(apiTokens.userId, user.id))
    .orderBy(desc(apiTokens.createdAt))
  return rows.map(tokenModel)
}

export async function create(db: Database, user: User, input: { name: string; scope: ApiTokenScope }) {
  const existing = await db.$count(apiTokens, eq(apiTokens.userId, user.id))
  if (existing >= MAX_TOKENS_PER_USER) {
    throw badRequest(`Limite de ${MAX_TOKENS_PER_USER} tokens. Revogue um que não usa mais.`)
  }
  const secret = TOKEN_PREFIX + base64Url(crypto.getRandomValues(new Uint8Array(32)))
  const [token] = await db
    .insert(apiTokens)
    .values({
      id: crypto.randomUUID(),
      userId: user.id,
      name: input.name,
      tokenHash: await sha256Hex(secret),
      prefix: secret.slice(0, TOKEN_PREFIX.length + 4),
      scope: input.scope,
      createdAt: new Date().toISOString(),
    })
    .returning()
  return { ...tokenModel(token!), token: secret }
}

export async function revoke(db: Database, user: User, id: string) {
  const [deleted] = await db
    .delete(apiTokens)
    .where(and(eq(apiTokens.id, id), eq(apiTokens.userId, user.id)))
    .returning({ id: apiTokens.id })
  if (!deleted) throw notFound("Token não encontrado")
}

/** Usuário e token de um Bearer `fin_pat_...`; null se não existir (revogado ou inválido). */
export async function authenticate(db: Database, secret: string) {
  const row = await db
    .select({ token: apiTokens, user: users })
    .from(apiTokens)
    .innerJoin(users, eq(users.id, apiTokens.userId))
    .where(eq(apiTokens.tokenHash, await sha256Hex(secret)))
    .get()
  if (!row) return null

  const now = Date.now()
  const lastUsed = row.token.lastUsedAt ? Date.parse(row.token.lastUsedAt) : 0
  if (now - lastUsed > LAST_USED_RESOLUTION_MS) {
    await db
      .update(apiTokens)
      .set({ lastUsedAt: new Date(now).toISOString() })
      .where(eq(apiTokens.id, row.token.id))
  }
  return row
}
