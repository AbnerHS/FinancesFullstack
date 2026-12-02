import QtQuick
import qs.Common
import qs.Widgets
import qs.Modules.Plugins

PluginSettings {
    id: root
    pluginId: "finances"

    StyledText {
        width: parent.width
        text: "Finances"
        font.pixelSize: Theme.fontSizeLarge
        font.weight: Font.Bold
        color: Theme.surfaceText
    }

    StyledText {
        width: parent.width
        text: "Crie um token em Perfil → Tokens de acesso no app. \"Ler e lançar\" permite lançar transações e marcar contas como pagas pelo widget; \"Só leitura\" só mostra o resumo."
        font.pixelSize: Theme.fontSizeSmall
        color: Theme.surfaceVariantText
        wrapMode: Text.WordWrap
    }

    StringSetting {
        settingKey: "apiUrl"
        label: "Endereço do app"
        description: "A mesma URL que você abre no navegador (sem /api)."
        defaultValue: ""
        placeholder: "https://finances.exemplo.workers.dev"
    }

    StringSetting {
        settingKey: "token"
        label: "Token de acesso"
        description: "Começa com fin_pat_. Fica salvo nas configurações do DMS, no seu usuário."
        defaultValue: ""
        placeholder: "fin_pat_..."
    }

    StringSetting {
        settingKey: "planId"
        label: "Plano (opcional)"
        description: "ID do plano a mostrar. Vazio: o primeiro plano, ou o escolhido no próprio widget."
        defaultValue: ""
        placeholder: ""
    }

    SliderSetting {
        settingKey: "refreshMinutes"
        label: "Atualizar a cada"
        description: "O widget também atualiza ao abrir e depois de cada lançamento."
        defaultValue: 10
        minimum: 1
        maximum: 60
        unit: "min"
        startIcon: "sync"
    }

    ToggleSetting {
        settingKey: "showBalanceInBar"
        label: "Mostrar o saldo na barra"
        description: "Desligado, a barra mostra só o ícone (bom para compartilhar a tela)."
        defaultValue: true
    }
}
