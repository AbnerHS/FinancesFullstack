.pragma library

// Formatação e datas do widget (sem dependências do Qt além do Number/Date do JS).

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto",
                "setembro", "outubro", "novembro", "dezembro"];

function pad(n) {
    return n < 10 ? "0" + n : String(n);
}

/** 1234.5 → "R$ 1.234,50" (negativos com sinal antes do R$). */
function currency(value) {
    const n = Number(value) || 0;
    const fixed = Math.abs(n).toFixed(2).split(".");
    const int = fixed[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return (n < 0 ? "-" : "") + "R$ " + int + "," + fixed[1];
}

/** Versão curta para a barra: "R$ 2,3 mil", "R$ 850". */
function compactCurrency(value) {
    const n = Number(value) || 0;
    const abs = Math.abs(n);
    const sign = n < 0 ? "-" : "";
    if (abs >= 1000000)
        return sign + "R$ " + (abs / 1000000).toFixed(1).replace(".", ",") + " mi";
    if (abs >= 10000)
        return sign + "R$ " + Math.round(abs / 1000) + " mil";
    if (abs >= 1000)
        return sign + "R$ " + (abs / 1000).toFixed(1).replace(".", ",") + " mil";
    return sign + "R$ " + Math.round(abs);
}

/** "2026-12" → "dezembro 2026" */
function monthLabel(yearMonth) {
    if (!yearMonth)
        return "";
    const parts = yearMonth.split("-");
    return MONTHS[Number(parts[1]) - 1] + " " + parts[0];
}

/** "2026-12" + (-1) → "2026-11" */
function addMonths(yearMonth, delta) {
    const parts = yearMonth.split("-").map(Number);
    const d = new Date(parts[0], parts[1] - 1 + delta, 1);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1);
}

/** Data local de hoje, AAAA-MM-DD. */
function todayIso() {
    const d = new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}

/** "2026-12-05" → "05/12" */
function shortDate(iso) {
    if (!iso)
        return "";
    const parts = iso.split("-");
    return parts[2] + "/" + parts[1];
}

/** "2026-12-05" → "05/12/2026" */
function brDate(iso) {
    if (!iso)
        return "";
    const parts = iso.split("-");
    return parts[2] + "/" + parts[1] + "/" + parts[0];
}

/** "05/12/2026" ou "05/12" (ano de `fallbackYear`) → "2026-12-05"; null se inválida. */
function parseBrDate(text, fallbackYear) {
    const m = String(text || "").trim().match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/);
    if (!m)
        return null;
    const day = Number(m[1]), month = Number(m[2]), year = m[3] ? Number(m[3]) : Number(fallbackYear);
    const d = new Date(year, month - 1, day);
    if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day)
        return null;
    return year + "-" + pad(month) + "-" + pad(day);
}

/** "12,50", "1.234,5", "12.5" → número; NaN se inválido. */
function parseAmount(text) {
    let s = String(text || "").replace(/[R$\s]/g, "");
    if (s.indexOf(",") >= 0)
        s = s.replace(/\./g, "").replace(",", ".");
    if (!/^\d+(\.\d{1,2})?$/.test(s))
        return NaN;
    return Number(s);
}
