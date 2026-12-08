import { eq } from "drizzle-orm"
import { createMiddleware } from "hono/factory"
import { users } from "../db/schema.ts"
import { forbidden, unauthorized } from "../lib/errors.ts"
import { verifyToken } from "../lib/jwt.ts"
import * as apiTokens from "../services/api-tokens.ts"
import { normalizeEmail } from "../services/auth.ts"
import type { AppEnv } from "../types.ts"

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"])

/**
 * Conta (perfil, senha, tokens) só com a sessão do app: um token pessoal vazado não troca a
 * senha nem cria outros tokens.
 */
function isAccountRoute(method: string, path: string) {
  if (path.startsWith("/api/users/me/api-tokens")) return true
  return !READ_METHODS.has(method) && path.startsWith("/api/users/")
}

// Equivalente ao JwtAuthenticationFilter + SecurityConfiguration: exige Bearer válido e carrega o
// usuário em `c.get("user")`. Aceita o access token da sessão ou um token pessoal (`fin_pat_...`).
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const header = c.req.header("Authorization")
  if (!header?.startsWith("Bearer ")) {
    throw unauthorized("Token de acesso ausente")
  }
  const credential = header.slice(7)

  if (apiTokens.isApiToken(credential)) {
    const found = await apiTokens.authenticate(c.var.db, credential)
    if (!found) {
      throw unauthorized("Token pessoal inválido ou revogado")
    }
    const method = c.req.method.toUpperCase()
    if (isAccountRoute(method, c.req.path)) {
      throw forbidden("Tokens pessoais não gerenciam a conta. Use o app.")
    }
    if (found.token.scope === "READ" && !READ_METHODS.has(method)) {
      throw forbidden("Este token é só de leitura.")
    }
    c.set("user", found.user)
    c.set("apiTokenScope", found.token.scope)
    await next()
    // Clientes leves (widgets) escondem os botões de escrita sem precisar errar uma vez.
    c.res.headers.set("X-Token-Scope", found.token.scope)
    return
  }

  const email = await verifyToken(c.env, "access", credential)
  if (!email) {
    throw unauthorized("Token de acesso inválido ou expirado")
  }

  const user = await c.var.db.query.users.findFirst({ where: eq(users.email, normalizeEmail(email)) })
  if (!user) {
    throw unauthorized("Usuário não encontrado")
  }

  c.set("user", user)
  await next()
})
