import { formatNumber, getDisplayName, toTitleCase } from '../utils.js';
import { getTickerColor, getSectorColor, getLocationColor } from '../config.js';
import { DetailSheet } from './DetailSheet.js';

const { createElement: h } = React;

export function CompanyDetail({ company, onDismiss, stackLevel = 0 }) {
  const companyName = company.name ? toTitleCase(company.name) : company.ticker;
  const tickerColor = getTickerColor(company.ticker, company.sector);
  const sectorColor = getSectorColor(company.sector);
  const locationColor = getLocationColor(company.location);
  const detailRow = (label, value, valueColor = "#fff") => h("div", {
    style: {
      display: "flex",
      justifyContent: "space-between",
      gap: 16,
      padding: "12px 0"
    }
  },
    h("span", { style: { color: "#8e8e93" } }, label),
    h("span", { style: { color: valueColor, textAlign: "right" } }, value)
  );

  return h(DetailSheet, {
    title: companyName,
    ticker: company.ticker,
    tickerColor,
    stackLevel,
    onDismiss
  },
    h("div", null,
      h("div", { style: { fontSize: 14, fontWeight: 600, color: "#fff", marginBottom: 4 } }, "Company information"),
      detailRow("Sector", company.sector || "—", sectorColor),
      detailRow("Country / region", company.location || "—", locationColor)
    ),

    h("div", { style: { marginTop: 4, paddingTop: 14 } },
      h("div", { style: { fontSize: 12, fontWeight: 600, color: "#8e8e93", marginBottom: 8 } }, "Business description"),
      h("p", { style: { fontSize: 14, lineHeight: 1.65, color: "#d1d1d6", whiteSpace: "pre-line" } },
        company.description || "No description available yet. Descriptions are added during the weekly data update."
      )
    ),

    (company.value != null || company.weight != null) && h("div", {
      style: {
        marginTop: 14,
        paddingTop: 14
      }
    },
      h("div", null,
        h("div", { style: { fontSize: 14, fontWeight: 600, color: "#fff", marginBottom: 4 } }, "Portfolio exposure"),
        company.value != null && detailRow("Estimated value", `${formatNumber(company.value)} €`),
        company.pct != null && detailRow("Share of portfolio", `${Number(company.pct).toFixed(2)}%`),
        company.etfTicker && detailRow(`${getDisplayName(company.etfTicker)} holding`, `${Number(company.weight || 0).toFixed(2)}%`),
        h("div", { style: { fontSize: 11, color: "#636366", marginTop: 8 } },
          company.etfTicker
            ? "Estimated from the ETF's current portfolio value and published holding weight."
            : "Aggregated estimate from the current ETF holdings in your portfolio."
        )
      )
    )
  );
}