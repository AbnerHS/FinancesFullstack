import QtQuick
import Quickshell
import qs.Common
import qs.Services
import qs.DCommon.Widgets
import qs.Modules.Plugins
import "Format.js" as Fmt

PluginComponent {
    id: root

    // --- Configuração (Configurações do DMS → Plugins → Finances) ---------------------------
    readonly property string baseUrl: String(pluginData.apiUrl || "").trim().replace(/\/+$/, "")
    readonly property string token: String(pluginData.token || "").trim()
    readonly property string preferredPlanId: String(pluginData.planId || "").trim()
    readonly property int refreshMinutes: pluginData.refreshMinutes || 10
    readonly property bool showBalanceInBar: pluginData.showBalanceInBar ?? true
    readonly property bool configured: baseUrl !== "" && token !== ""

    // --- Estado -----------------------------------------------------------------------------
    property var plans: []
    property var categories: []
    property var overview: null
    property string activePlanId: ""
    // Mês visto no popout; vazio = mês atual (o servidor decide no fuso do app).
    property string viewMonth: ""
    property bool loading: false
    property bool saving: false
    property string errorText: ""
    // Escopo do token: descoberto ao tentar escrever (403 "só de leitura").
    property bool readOnly: false

    readonly property var activePlan: plans.find(p => p.id === activePlanId) || null
    readonly property bool isCurrentMonth: overview ? overview.month === overview.today.slice(0, 7) : true

    onConfiguredChanged: reload()
    onBaseUrlChanged: reload()
    onTokenChanged: {
        readOnly = false;
        reload();
    }
    onPreferredPlanIdChanged: reload()
    Component.onCompleted: reload()

    Timer {
        interval: Math.max(1, root.refreshMinutes) * 60 * 1000
        running: root.configured
        repeat: true
        onTriggered: root.loadOverview()
    }

    // --- API --------------------------------------------------------------------------------

    function request(method, path, body, callback) {
        const xhr = new XMLHttpRequest();
        xhr.onreadystatechange = function () {
            if (xhr.readyState !== XMLHttpRequest.DONE)
                return;
            let data = null;
            try {
                data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
            } catch (e) {
                data = null;
            }
            if (xhr.status >= 200 && xhr.status < 300) {
                callback(null, data);
                return;
            }
            let message;
            if (xhr.status === 0)
                message = "Sem conexão com " + root.baseUrl;
            else if (xhr.status === 401)
                message = "Token inválido ou revogado. Crie outro no app.";
            else
                message = (data && (data.detail || data.title)) || ("Erro " + xhr.status);
            callback({
                status: xhr.status,
                message: message
            }, data);
        };
        xhr.open(method, root.baseUrl + "/api" + path);
        xhr.setRequestHeader("Authorization", "Bearer " + root.token);
        xhr.setRequestHeader("Accept", "application/json");
        if (body !== undefined && body !== null) {
            xhr.setRequestHeader("Content-Type", "application/json");
            xhr.send(JSON.stringify(body));
        } else {
            xhr.send();
        }
    }

    function reload() {
        if (!configured) {
            plans = [];
            overview = null;
            errorText = "";
            return;
        }
        loading = true;
        request("GET", "/users/me/plans", null, (err, data) => {
            if (err) {
                loading = false;
                errorText = err.message;
                return;
            }
            plans = (data && data._embedded && data._embedded.plans) || [];
            const saved = plans.find(p => p.id === preferredPlanId);
            activePlanId = saved ? saved.id : (plans.length > 0 ? plans[0].id : "");
            if (!activePlanId) {
                loading = false;
                overview = null;
                errorText = "Nenhum plano. Crie um no app.";
                return;
            }
            loadOverview();
        });
        request("GET", "/transaction-categories", null, (err, data) => {
            if (!err)
                categories = ((data && data._embedded && data._embedded.transactionCategories) || []).slice().sort((a, b) => String(a.name).localeCompare(String(b.name), "pt-BR"));
        });
    }

    function loadOverview() {
        if (!configured || !activePlanId)
            return;
        loading = true;
        const query = viewMonth ? "?month=" + viewMonth : "";
        request("GET", "/plans/" + activePlanId + "/overview" + query, null, (err, data) => {
            loading = false;
            if (err) {
                errorText = err.message;
                return;
            }
            errorText = "";
            overview = data;
        });
    }

    function selectPlan(planId) {
        if (planId === activePlanId)
            return;
        activePlanId = planId;
        overview = null;
        // Guarda a escolha: a barra continua no mesmo plano depois de reiniciar.
        pluginService?.savePluginData(pluginId, "planId", planId);
    }

    function shiftMonth(delta) {
        if (!overview)
            return;
        const next = Fmt.addMonths(overview.month, delta);
        viewMonth = next === overview.today.slice(0, 7) ? "" : next;
        loadOverview();
    }

    function handleWriteError(err) {
        if (err.status === 403 && /leitura/.test(err.message))
            readOnly = true;
        ToastService.showError(err.message);
    }

    /** Lança a transação no plano ativo. `done(ok)` limpa o formulário no sucesso. */
    function createTransaction(input, done) {
        saving = true;
        const body = {
            planId: activePlanId,
            description: input.description,
            amount: input.amount,
            type: input.type,
            referenceDate: input.referenceDate,
            category: input.categoryId ? {
                id: input.categoryId
            } : (input.categoryName ? {
                    name: input.categoryName
                } : null),
            // Igual ao app: despesa sem vencimento nasce PENDING; receita sem status.
            paymentStatus: input.type === "EXPENSE" ? "PENDING" : null,
            dueDate: null,
            paymentDate: null
        };
        request("POST", "/transactions", body, err => {
            saving = false;
            if (err) {
                handleWriteError(err);
                done(false);
                return;
            }
            ToastService.showInfo((input.type === "EXPENSE" ? "Saída" : "Entrada") + " lançada: " + input.description + " · " + Fmt.currency(input.amount));
            done(true);
            loadOverview();
        });
    }

    /** Edita um lançamento. Só manda o que o formulário mostra; status e vencimento ficam. */
    function updateTransaction(id, input, done) {
        saving = true;
        request("PATCH", "/transactions/" + id, {
            description: input.description,
            amount: input.amount,
            type: input.type,
            referenceDate: input.referenceDate,
            category: input.categoryId ? {
                id: input.categoryId
            } : null
        }, err => {
            saving = false;
            if (err) {
                handleWriteError(err);
                done(false);
                return;
            }
            ToastService.showInfo("Lançamento atualizado: " + input.description + " · " + Fmt.currency(input.amount));
            done(true);
            loadOverview();
        });
    }

    function markBillPaid(bill) {
        const path = bill.kind === "INVOICE" ? "/credit-card-invoices/" + bill.id : "/transactions/" + bill.id;
        request("PATCH", path, {
            paymentStatus: "PAID",
            paymentDate: Fmt.todayIso()
        }, err => {
            if (err) {
                handleWriteError(err);
                return;
            }
            ToastService.showInfo("Pago: " + bill.description);
            loadOverview();
        });
    }

    // --- Barra ------------------------------------------------------------------------------

    readonly property color balanceColor: !overview ? Theme.surfaceText : overview.balance < 0 ? Theme.error : Theme.surfaceText
    readonly property string barText: {
        if (!configured)
            return "Configurar";
        if (!overview)
            return errorText ? "!" : "…";
        return Fmt.compactCurrency(overview.balance);
    }

    horizontalBarPill: Row {
        spacing: Theme.spacingXS

        DIcon {
            anchors.verticalCenter: parent.verticalCenter
            name: "account_balance_wallet"
            size: root.iconSize
            color: root.errorText ? Theme.error : Theme.primary
        }

        StyledText {
            anchors.verticalCenter: parent.verticalCenter
            visible: root.showBalanceInBar || !root.configured
            text: root.barText
            font.pixelSize: root.textSize
            color: root.balanceColor
        }
    }

    verticalBarPill: Column {
        spacing: Theme.spacingXS

        DIcon {
            anchors.horizontalCenter: parent.horizontalCenter
            name: "account_balance_wallet"
            size: root.iconSize
            color: root.errorText ? Theme.error : Theme.primary
        }

        StyledText {
            anchors.horizontalCenter: parent.horizontalCenter
            visible: root.showBalanceInBar && !!root.overview
            text: root.overview ? Fmt.compactCurrency(root.overview.balance).replace("R$ ", "") : ""
            font.pixelSize: Theme.fontSizeSmall
            color: root.balanceColor
        }
    }

    // --- Popout -----------------------------------------------------------------------------

    popoutWidth: 420
    popoutHeight: 640

    popoutContent: Component {
        FinancesPopout {
            widget: root
        }
    }
}
