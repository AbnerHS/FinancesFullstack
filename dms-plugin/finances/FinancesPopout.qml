import QtQuick
import Quickshell
import qs.Common
import qs.DCommon.Widgets
import "Format.js" as Fmt

// Popout do widget: resumo do mês, contas a pagar, últimos lançamentos e lançamento rápido.
// O estado e as chamadas à API ficam no FinancesWidget (`widget`).
FocusScope {
    id: popout

    required property var widget
    property var parentPopout: null

    readonly property var overview: widget.overview
    readonly property int sectionGap: Theme.spacingM

    implicitWidth: 400
    implicitHeight: 600

    Connections {
        target: popout.parentPopout
        function onOpened() {
            popout.widget.loadOverview();
            Qt.callLater(() => descriptionField.forceActiveFocus());
        }
    }

    // --- Formulário -------------------------------------------------------------------------
    property string formType: "EXPENSE"
    property string formCategory: ""
    property string formError: ""
    // Id do lançamento em edição; vazio = lançar um novo.
    property string editingId: ""
    readonly property bool editing: editingId !== ""

    function defaultDateText() {
        if (!overview || widget.isCurrentMonth)
            return Fmt.brDate(Fmt.todayIso());
        return Fmt.brDate(overview.month + "-01");
    }

    function resetForm() {
        editingId = "";
        descriptionField.text = "";
        amountField.text = "";
        dateField.text = defaultDateText();
        formError = "";
        descriptionField.forceActiveFocus();
    }

    /** Carrega um lançamento recente no formulário para editar. */
    function startEdit(item) {
        if (widget.readOnly)
            return;
        editingId = item.id;
        formType = item.type;
        const category = widget.categories.find(c => c.id === item.categoryId);
        formCategory = category ? category.name : "";
        descriptionField.text = item.description || "";
        amountField.text = Number(item.amount).toFixed(2).replace(".", ",");
        dateField.text = Fmt.brDate(item.referenceDate);
        formError = "";
        Qt.callLater(() => {
            scroller.contentY = Math.max(0, scroller.contentHeight - scroller.height);
            descriptionField.forceActiveFocus();
        });
    }

    function submit() {
        if (widget.saving)
            return;
        const description = descriptionField.text.trim();
        const amount = Fmt.parseAmount(amountField.text);
        const year = overview ? overview.month.slice(0, 4) : Fmt.todayIso().slice(0, 4);
        const referenceDate = Fmt.parseBrDate(dateField.text, year);
        if (!description) {
            formError = "Informe a descrição.";
            descriptionField.forceActiveFocus();
            return;
        }
        if (!(amount > 0)) {
            formError = "Valor inválido (ex.: 25,90).";
            amountField.forceActiveFocus();
            return;
        }
        if (!referenceDate) {
            formError = "Data inválida (dd/mm ou dd/mm/aaaa).";
            dateField.forceActiveFocus();
            return;
        }
        formError = "";
        const category = widget.categories.find(c => c.name === formCategory);
        const input = {
            description: description,
            amount: amount,
            type: formType,
            referenceDate: referenceDate,
            categoryId: category ? category.id : "",
            categoryName: ""
        };
        const done = ok => {
            if (ok)
                resetForm();
        };
        if (editing)
            widget.updateTransaction(editingId, input, done);
        else
            widget.createTransaction(input, done);
    }

    Connections {
        target: popout.widget
        function onOverviewChanged() {
            // Data padrão acompanha o mês visto, a menos que o usuário já tenha digitado algo.
            if (!popout.editing && !dateField.inputFocused && !descriptionField.text)
                dateField.text = popout.defaultDateText();
        }
    }

    // --- Layout -----------------------------------------------------------------------------

    DFlickable {
        id: scroller
        anchors.fill: parent
        contentHeight: content.implicitHeight
        clip: true

        Column {
            id: content
            width: scroller.width
            spacing: popout.sectionGap

            // Plano + ações
            Row {
                width: parent.width
                spacing: Theme.spacingS

                Item {
                    width: parent.width - actions.width - Theme.spacingS
                    height: Math.max(planName.implicitHeight, planDropdown.implicitHeight)

                    StyledText {
                        id: planName
                        anchors.verticalCenter: parent.verticalCenter
                        visible: popout.widget.plans.length <= 1
                        width: parent.width
                        elide: Text.ElideRight
                        text: popout.widget.activePlan ? (popout.widget.activePlan.name || "Plano") : "Finances"
                        font.pixelSize: Theme.fontSizeLarge
                        font.weight: Font.Bold
                        color: Theme.surfaceText
                    }

                    DDropdown {
                        id: planDropdown
                        anchors.verticalCenter: parent.verticalCenter
                        visible: popout.widget.plans.length > 1
                        compactMode: true
                        dropdownWidth: parent.width
                        options: popout.widget.plans.map(p => p.name || "Plano")
                        currentValue: popout.widget.activePlan ? (popout.widget.activePlan.name || "Plano") : ""
                        onValueChanged: value => {
                            const plan = popout.widget.plans.find(p => (p.name || "Plano") === value);
                            if (plan) {
                                popout.widget.selectPlan(plan.id);
                                popout.widget.loadOverview();
                            }
                        }
                    }
                }

                Row {
                    id: actions
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: Theme.spacingXS

                    DActionButton {
                        iconName: "refresh"
                        tooltipText: "Atualizar"
                        enabled: popout.widget.configured && !popout.widget.loading
                        onClicked: popout.widget.reload()
                    }

                    DActionButton {
                        iconName: "open_in_new"
                        tooltipText: "Abrir o app"
                        enabled: popout.widget.baseUrl !== ""
                        onClicked: Qt.openUrlExternally(popout.widget.baseUrl)
                    }
                }
            }

            // Não configurado / erro
            StyledText {
                width: parent.width
                visible: !popout.widget.configured
                wrapMode: Text.WordWrap
                text: "Abra Configurações → Plugins → Finances e informe o endereço do app e um token (Perfil → Tokens de acesso)."
                color: Theme.surfaceVariantText
                font.pixelSize: Theme.fontSizeMedium
            }

            StyledText {
                width: parent.width
                visible: popout.widget.configured && popout.widget.errorText !== ""
                wrapMode: Text.WordWrap
                text: popout.widget.errorText
                color: Theme.error
                font.pixelSize: Theme.fontSizeMedium
            }

            // Mês
            Item {
                width: parent.width
                height: monthLabel.implicitHeight + Theme.spacingS
                visible: !!popout.overview

                DActionButton {
                    anchors.left: parent.left
                    anchors.verticalCenter: parent.verticalCenter
                    iconName: "chevron_left"
                    tooltipText: "Mês anterior"
                    onClicked: popout.widget.shiftMonth(-1)
                }

                Column {
                    anchors.centerIn: parent

                    StyledText {
                        id: monthLabel
                        anchors.horizontalCenter: parent.horizontalCenter
                        text: popout.overview ? Fmt.monthLabel(popout.overview.month) : ""
                        font.pixelSize: Theme.fontSizeLarge
                        font.weight: Font.Medium
                        color: Theme.surfaceText
                    }

                    StyledText {
                        anchors.horizontalCenter: parent.horizontalCenter
                        visible: !popout.widget.isCurrentMonth
                        text: "voltar ao mês atual"
                        font.pixelSize: Theme.fontSizeSmall
                        color: Theme.primary

                        MouseArea {
                            anchors.fill: parent
                            cursorShape: Qt.PointingHandCursor
                            onClicked: {
                                popout.widget.viewMonth = "";
                                popout.widget.loadOverview();
                            }
                        }
                    }
                }

                DActionButton {
                    anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    iconName: "chevron_right"
                    tooltipText: "Próximo mês"
                    onClicked: popout.widget.shiftMonth(1)
                }
            }

            // KPIs
            Row {
                width: parent.width
                spacing: Theme.spacingS
                visible: !!popout.overview

                Repeater {
                    model: popout.overview ? [
                        {
                            label: "Receitas",
                            value: popout.overview.incomes,
                            color: Theme.success
                        },
                        {
                            label: "Despesas",
                            value: popout.overview.expenses,
                            color: Theme.error
                        },
                        {
                            label: "Saldo",
                            value: popout.overview.balance,
                            color: popout.overview.balance < 0 ? Theme.error : Theme.primary
                        }
                    ] : []

                    delegate: Rectangle {
                        required property var modelData
                        width: (content.width - Theme.spacingS * 2) / 3
                        height: kpiColumn.implicitHeight + Theme.spacingM * 2
                        radius: Theme.cornerRadius
                        color: Theme.surfaceContainerHigh

                        Column {
                            id: kpiColumn
                            anchors.centerIn: parent
                            width: parent.width - Theme.spacingM * 2
                            spacing: 2

                            StyledText {
                                text: modelData.label
                                font.pixelSize: Theme.fontSizeSmall
                                color: Theme.surfaceVariantText
                            }

                            StyledText {
                                width: parent.width
                                elide: Text.ElideRight
                                text: Fmt.currency(modelData.value)
                                font.pixelSize: Theme.fontSizeMedium
                                font.weight: Font.Bold
                                color: modelData.color
                            }
                        }
                    }
                }
            }

            StyledText {
                width: parent.width
                visible: !!popout.overview && popout.overview.forecastPending > 0
                wrapMode: Text.WordWrap
                text: popout.overview ? "Inclui " + Fmt.currency(popout.overview.forecastPending) + " previstos que ainda faltam gastar." : ""
                font.pixelSize: Theme.fontSizeSmall
                color: Theme.surfaceVariantText
            }

            // Contas a pagar
            Column {
                width: parent.width
                spacing: Theme.spacingXS
                visible: !!popout.overview && popout.overview.bills.length > 0

                StyledText {
                    text: popout.overview ? "Contas a pagar · " + Fmt.currency(popout.overview.billsPendingTotal) : ""
                    font.pixelSize: Theme.fontSizeMedium
                    font.weight: Font.Medium
                    color: Theme.surfaceText
                }

                Repeater {
                    model: popout.overview ? popout.overview.bills : []

                    delegate: Item {
                        required property var modelData
                        width: content.width
                        height: Math.max(billText.implicitHeight, payButton.height) + 2

                        StyledText {
                            id: billText
                            anchors.left: parent.left
                            anchors.right: billAmount.left
                            anchors.rightMargin: Theme.spacingS
                            anchors.verticalCenter: parent.verticalCenter
                            elide: Text.ElideRight
                            text: Fmt.shortDate(modelData.dueDate) + "  " + modelData.description
                            font.pixelSize: Theme.fontSizeMedium
                            color: modelData.overdue ? Theme.error : Theme.surfaceText
                        }

                        StyledText {
                            id: billAmount
                            anchors.right: payButton.left
                            anchors.rightMargin: Theme.spacingXS
                            anchors.verticalCenter: parent.verticalCenter
                            text: Fmt.currency(modelData.amount)
                            font.pixelSize: Theme.fontSizeMedium
                            color: Theme.surfaceText
                        }

                        DActionButton {
                            id: payButton
                            anchors.right: parent.right
                            anchors.verticalCenter: parent.verticalCenter
                            iconName: "check_circle"
                            tooltipText: "Marcar como paga hoje"
                            // Previsão não é conta real; token de leitura não escreve.
                            visible: modelData.kind !== "FORECAST" && !popout.widget.readOnly
                            onClicked: popout.widget.markBillPaid(modelData)
                        }
                    }
                }
            }

            // Últimos lançamentos
            Column {
                width: parent.width
                spacing: Theme.spacingXS
                visible: !!popout.overview && popout.overview.recent.length > 0

                StyledText {
                    text: "Últimos lançamentos"
                    font.pixelSize: Theme.fontSizeMedium
                    font.weight: Font.Medium
                    color: Theme.surfaceText
                }

                Repeater {
                    model: popout.overview ? popout.overview.recent : []

                    delegate: Rectangle {
                        id: recentRow
                        required property var modelData
                        readonly property bool selected: popout.editingId === modelData.id
                        width: content.width
                        height: recentText.implicitHeight + Theme.spacingXS * 2
                        radius: Theme.cornerRadius / 2
                        color: selected ? Theme.primaryContainer : recentMouse.containsMouse && !popout.widget.readOnly ? Theme.surfaceContainerHigh : "transparent"

                        StyledText {
                            id: recentText
                            anchors.left: parent.left
                            anchors.leftMargin: Theme.spacingXS
                            anchors.right: recentAmount.left
                            anchors.rightMargin: Theme.spacingS
                            anchors.verticalCenter: parent.verticalCenter
                            elide: Text.ElideRight
                            text: Fmt.shortDate(recentRow.modelData.referenceDate) + "  " + recentRow.modelData.description + (recentRow.modelData.category ? "  · " + recentRow.modelData.category : "")
                            font.pixelSize: Theme.fontSizeMedium
                            color: Theme.surfaceVariantText
                        }

                        StyledText {
                            id: recentAmount
                            anchors.right: editIcon.left
                            anchors.rightMargin: Theme.spacingXS
                            anchors.verticalCenter: parent.verticalCenter
                            text: (recentRow.modelData.type === "EXPENSE" ? "-" : "+") + Fmt.currency(recentRow.modelData.amount)
                            font.pixelSize: Theme.fontSizeMedium
                            color: recentRow.modelData.type === "EXPENSE" ? Theme.error : Theme.success
                        }

                        DIcon {
                            id: editIcon
                            anchors.right: parent.right
                            anchors.rightMargin: Theme.spacingXS
                            anchors.verticalCenter: parent.verticalCenter
                            name: "edit"
                            size: Theme.iconSizeSmall
                            color: Theme.surfaceVariantText
                            // Ocupa o espaço sempre, para o valor não pular ao passar o mouse.
                            opacity: !popout.widget.readOnly && (recentMouse.containsMouse || recentRow.selected) ? 1 : 0
                        }

                        MouseArea {
                            id: recentMouse
                            anchors.fill: parent
                            hoverEnabled: true
                            enabled: !popout.widget.readOnly
                            cursorShape: Qt.PointingHandCursor
                            onClicked: recentRow.selected ? popout.resetForm() : popout.startEdit(recentRow.modelData)
                        }
                    }
                }
            }

            // Lançamento rápido
            Rectangle {
                width: parent.width
                height: formColumn.implicitHeight + Theme.spacingM * 2
                radius: Theme.cornerRadius
                color: Theme.surfaceContainer
                visible: popout.widget.configured && !!popout.widget.activePlan

                Column {
                    id: formColumn
                    x: Theme.spacingM
                    y: Theme.spacingM
                    width: parent.width - Theme.spacingM * 2
                    spacing: Theme.spacingS

                    StyledText {
                        text: popout.editing ? "Editar lançamento" : "Lançar"
                        font.pixelSize: Theme.fontSizeMedium
                        font.weight: Font.Medium
                        color: Theme.surfaceText
                    }

                    StyledText {
                        width: parent.width
                        visible: popout.widget.readOnly
                        wrapMode: Text.WordWrap
                        text: "Este token é só de leitura. Crie um com \"Ler e lançar\" no app para lançar por aqui."
                        font.pixelSize: Theme.fontSizeSmall
                        color: Theme.surfaceVariantText
                    }

                    DButtonGroup {
                        width: parent.width
                        fillWidth: true
                        size: "small"
                        visible: !popout.widget.readOnly
                        model: ["Saída", "Entrada"]
                        currentIndex: popout.formType === "EXPENSE" ? 0 : 1
                        selectionMode: "single"
                        onSelectionChanged: (index, selected) => {
                            if (selected)
                                popout.formType = index === 0 ? "EXPENSE" : "REVENUE";
                        }
                    }

                    DTextField {
                        id: descriptionField
                        width: parent.width
                        visible: !popout.widget.readOnly
                        placeholderText: "Descrição (ex.: Mercado)"
                        maximumLength: 120
                        onAccepted: amountField.forceActiveFocus()
                    }

                    Row {
                        width: parent.width
                        spacing: Theme.spacingS
                        visible: !popout.widget.readOnly

                        DTextField {
                            id: amountField
                            width: (parent.width - Theme.spacingS) / 2
                            placeholderText: "Valor (25,90)"
                            leftIconName: "payments"
                            onAccepted: popout.submit()
                        }

                        DTextField {
                            id: dateField
                            width: (parent.width - Theme.spacingS) / 2
                            placeholderText: "dd/mm/aaaa"
                            leftIconName: "event"
                            text: popout.defaultDateText()
                            onAccepted: popout.submit()
                        }
                    }

                    DDropdown {
                        width: parent.width
                        visible: !popout.widget.readOnly && popout.widget.categories.length > 0
                        compactMode: true
                        dropdownWidth: parent.width
                        enableFuzzySearch: true
                        options: ["Sem categoria"].concat(popout.widget.categories.map(c => c.name))
                        currentValue: popout.formCategory || "Sem categoria"
                        onValueChanged: value => popout.formCategory = value === "Sem categoria" ? "" : value
                    }

                    StyledText {
                        width: parent.width
                        visible: popout.formError !== ""
                        wrapMode: Text.WordWrap
                        text: popout.formError
                        font.pixelSize: Theme.fontSizeSmall
                        color: Theme.error
                    }

                    Row {
                        anchors.right: parent.right
                        spacing: Theme.spacingS
                        visible: !popout.widget.readOnly

                        DButton {
                            visible: popout.editing
                            text: "Cancelar"
                            variant: "tonal"
                            enabled: !popout.widget.saving
                            onClicked: popout.resetForm()
                        }

                        DButton {
                            text: popout.editing ? "Salvar" : popout.formType === "EXPENSE" ? "Lançar saída" : "Lançar entrada"
                            iconName: popout.editing ? "check" : "add"
                            busy: popout.widget.saving
                            enabled: !popout.widget.saving
                            onClicked: popout.submit()
                        }
                    }
                }
            }
        }
    }
}
