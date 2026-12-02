# Finances: plugin do DankMaterialShell

Widget da barra do [DankMaterialShell](https://danklinux.com) (Hyprland, niri...) para o FinancesFullstack:

- **Barra:** saldo do mês (o mesmo cálculo do resumo do app: receitas − despesas fora de fatura − faturas − o que falta das previsões).
- **Popout:** receitas, despesas e saldo; meses anteriores e próximos; contas a pagar do mês (com botão para marcar como paga hoje); últimos lançamentos.
- **Lançamento rápido:** saída ou entrada com descrição, valor, data e categoria. `Enter` no valor ou na data lança.
- **Editar:** clique num dos últimos lançamentos para abri-lo no formulário (descrição, valor, data, tipo e categoria); **Salvar** grava, **Cancelar** ou clicar de novo desiste.

## Instalação

```bash
ln -s "$PWD/dms-plugin/finances" ~/.config/dms/plugins/finances
```

Depois: **Configurações do DMS → Plugins**, ative **Finances**, adicione o widget à barra e preencha:

| Campo | Valor |
|---|---|
| Endereço do app | a URL que você abre no navegador, sem `/api` (local: `http://localhost:8787`) |
| Token de acesso | crie em **Perfil → Tokens de acesso** no app |
| Plano | opcional; com mais de um plano, dá para trocar no próprio popout |

## Token

- **Ler e lançar** (`WRITE`): resumo, lançar, editar e marcar contas como pagas.
- **Só leitura** (`READ`): só o resumo; o formulário some.
- Nenhum token gerencia a conta: perfil, senha e tokens só pelo app. Revogar no app corta o acesso na hora.
- O valor fica nas configurações do DMS (`~/.config/DankMaterialShell/`), legível pelo seu usuário. Trate como senha.

## API usada

| Chamada | Uso |
|---|---|
| `GET /api/users/me/plans` | planos |
| `GET /api/transaction-categories` | categorias do formulário |
| `GET /api/plans/{id}/overview?month=AAAA-MM` | resumo do mês (sem `month`, o mês atual) |
| `POST /api/transactions` | lançar |
| `PATCH /api/transactions/{id}` | editar lançamento |
| `PATCH /api/transactions/{id}`, `PATCH /api/credit-card-invoices/{id}` | marcar como paga |
