import type { Database } from "./db/client.ts"
import type { ApiToken, User } from "./db/schema.ts"

export type AppEnv = {
  Bindings: Env
  Variables: {
    db: Database
    user: User
    /** Definido quando a requisição usa um token pessoal em vez da sessão. */
    apiTokenScope?: ApiToken["scope"]
  }
}
