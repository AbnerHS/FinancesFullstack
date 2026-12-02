import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Check, Copy, Eye, KeySquare, PencilLine, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button.tsx"
import {
  ConfirmationDialog,
  type ConfirmationDialogState,
} from "@/components/ui/confirmation-dialog.tsx"
import { FormError } from "@/components/ui/form-error.tsx"
import { Input } from "@/components/ui/input.tsx"
import { Label } from "@/components/ui/label.tsx"
import { PillGroup } from "@/components/ui/pill-group.tsx"
import { http } from "@/lib/api/http.ts"
import type { EmbeddedCollection } from "@/lib/api/types.ts"
import { getErrorMessage } from "@/lib/errors.ts"

type ApiTokenScope = "READ" | "WRITE"

type ApiToken = {
  id: string
  name: string
  prefix: string
  scope: ApiTokenScope
  createdAt: string
  lastUsedAt: string | null
}

const apiTokensKey = ["api-tokens"] as const

const apiTokenService = {
  async list() {
    const { data } = await http.get<EmbeddedCollection<ApiToken, "apiTokens">>(
      "/users/me/api-tokens"
    )
    return data?._embedded?.apiTokens ?? []
  },
  async create(payload: { name: string; scope: ApiTokenScope }) {
    const { data } = await http.post<ApiToken & { token: string }>(
      "/users/me/api-tokens",
      payload
    )
    return data
  },
  async revoke(id: string) {
    await http.delete(`/users/me/api-tokens/${id}`)
  },
}

const SCOPE_OPTIONS = [
  { value: "WRITE" as const, label: "Ler e lançar", icon: PencilLine },
  { value: "READ" as const, label: "Só leitura", icon: Eye },
]

const formatDateTime = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(
    new Date(iso)
  )

/**
 * Tokens pessoais para o widget do desktop (plugin do DankMaterialShell) e scripts. O valor só
 * aparece na criação; o servidor guarda apenas o hash.
 */
export function ApiTokensPanel() {
  const queryClient = useQueryClient()
  const [form, setForm] = useState<{ name: string; scope: ApiTokenScope }>({
    name: "",
    scope: "WRITE",
  })
  const [revealed, setRevealed] = useState<{ name: string; token: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const [confirmation, setConfirmation] = useState<ConfirmationDialogState | null>(null)

  const tokens = useQuery({ queryKey: apiTokensKey, queryFn: apiTokenService.list })
  const create = useMutation({
    mutationFn: apiTokenService.create,
    onSuccess: (created) => {
      setRevealed({ name: created.name, token: created.token })
      setCopied(false)
      setForm((current) => ({ ...current, name: "" }))
      void queryClient.invalidateQueries({ queryKey: apiTokensKey })
    },
  })
  const revoke = useMutation({
    mutationFn: apiTokenService.revoke,
    onSettled: () => queryClient.invalidateQueries({ queryKey: apiTokensKey }),
  })

  const copyToken = async () => {
    if (!revealed) return
    await navigator.clipboard.writeText(revealed.token)
    setCopied(true)
  }

  return (
    <section className="app-panel xl:col-span-2">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="app-eyebrow">Integrações</p>
          <h2 className="font-serif text-3xl font-semibold text-foreground">Tokens de acesso</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Para o widget do desktop e scripts. O token dá acesso aos seus planos sem senha:
            guarde como uma senha e revogue o que não usar mais. Ele não altera perfil, senha nem
            outros tokens.
          </p>
        </div>
        <div className="rounded-full bg-accent p-3 text-primary">
          <KeySquare size={18} />
        </div>
      </div>

      <form
        className="mt-6 grid gap-4 md:grid-cols-[minmax(0,1fr)_auto_auto] md:items-end"
        onSubmit={(event) => {
          event.preventDefault()
          create.mutate({ name: form.name.trim(), scope: form.scope })
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="api-token-name">Nome</Label>
          <Input
            id="api-token-name"
            placeholder="Ex.: Widget do desktop"
            maxLength={60}
            value={form.name}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
          />
        </div>
        <PillGroup
          id="api-token-scope"
          label="Permissão"
          options={SCOPE_OPTIONS}
          value={form.scope}
          onChange={(scope) => setForm((current) => ({ ...current, scope }))}
        />
        <Button
          type="submit"
          className="h-11"
          disabled={create.isPending || form.name.trim().length === 0}
        >
          {create.isPending ? "Criando..." : "Criar token"}
        </Button>
      </form>
      <FormError
        message={create.error ? getErrorMessage(create.error, "Não foi possível criar o token.") : null}
      />

      {revealed ? (
        <div className="mt-4 rounded-2xl border border-primary/30 bg-primary/8 p-4">
          <p className="text-sm font-medium text-foreground">
            Token “{revealed.name}” criado. Copie agora: ele não aparece de novo.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded-xl bg-background px-3 py-2 font-mono text-xs">
              {revealed.token}
            </code>
            <Button type="button" variant="outline" className="h-10" onClick={copyToken}>
              {copied ? <Check size={16} /> : <Copy size={16} />}
              {copied ? "Copiado" : "Copiar"}
            </Button>
            <Button type="button" variant="ghost" className="h-10" onClick={() => setRevealed(null)}>
              Fechar
            </Button>
          </div>
        </div>
      ) : null}

      <ul className="mt-6 divide-y divide-border">
        {tokens.isLoading ? (
          <li className="py-3 text-sm text-muted-foreground">Carregando...</li>
        ) : (tokens.data ?? []).length === 0 ? (
          <li className="py-3 text-sm text-muted-foreground">Nenhum token criado.</li>
        ) : (
          (tokens.data ?? []).map((token) => (
            <li key={token.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-medium text-foreground">
                  {token.name}
                  <span className="ml-2 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground">
                    {token.scope === "WRITE" ? "Ler e lançar" : "Só leitura"}
                  </span>
                </p>
                <p className="text-xs text-muted-foreground">
                  <span className="font-mono">{token.prefix}…</span> · criado em{" "}
                  {formatDateTime(token.createdAt)} ·{" "}
                  {token.lastUsedAt ? `usado em ${formatDateTime(token.lastUsedAt)}` : "nunca usado"}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                className="h-9 text-rose-600 hover:text-rose-700 dark:text-rose-400"
                disabled={revoke.isPending && revoke.variables === token.id}
                onClick={() =>
                  setConfirmation({
                    eyebrow: "Revogar",
                    title: `Revogar “${token.name}”?`,
                    description:
                      "O que usa este token (widget, script) perde o acesso na hora. Não dá para desfazer.",
                    confirmLabel: "Revogar token",
                    onConfirm: () => revoke.mutate(token.id),
                  })
                }
              >
                <Trash2 size={16} />
                Revogar
              </Button>
            </li>
          ))
        )}
      </ul>
      <FormError
        message={revoke.error ? getErrorMessage(revoke.error, "Não foi possível revogar o token.") : null}
      />

      <ConfirmationDialog state={confirmation} onClose={() => setConfirmation(null)} />
    </section>
  )
}
