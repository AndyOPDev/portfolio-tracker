import { formatNumber, getDisplayName, toTitleCase } from '../utils.js';
import { getTickerColor, getSectorColor, getLocationColor } from '../config.js';
import { DetailSheet } from './DetailSheet.js';

const { createElement: h } = React;

export function CompanyDetail({ company, onDismiss, stackLevel = 0 }) {
  const companyName = company.name ? toTitleCase(company.name) : company.ticker;
  const tickerColor = getTickerColor(company.ticker, company.sector);
  const sectorColor = getSectorColor(company.sector);
  const locationColor = getLocationColor(company.location);
  const detailRow = (label, value, isLast = false, valueColor = "#fff") => h("div", {
    style: {
      display: "flex",
      justifyContent: "space-between",
      gap: 16,
      padding: "12px 0",
      borderBottom: isLast ? "none" : "0.5px solid #2C2C2E"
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
      detailRow("Sector", company.sector || "—", false, sectorColor),
      detailRow("Country / region", company.location || "—", true, locationColor)
    ),

    h("div", { style: { borderTop: "1px solid #2C2C2E", marginTop: 4, paddingTop: 14 } },
      h("div", { style: { fontSize: 12, fontWeight: 600, color: "#8e8e93", marginBottom: 8 } }, "Business description"),
      h("p", { style: { fontSize: 14, lineHeight: 1.65, color: "#d1d1d6", whiteSpace: "pre-line" } },
        company.description || "No description available yet. Descriptions are added during the weekly data update."
      )
    ),

    (company.value != null || company.weight != null) && h("div", {
      style: {
        marginTop: 14,
        borderTop: "1px solid #2C2C2E",
        paddingTop: 14
      }
    },
      h("div", { style: { background: "#111113", borderRadius: 8, padding: "12px 14px" } },
        h("div", { style: { fontSize: 14, fontWeight: 600, color: "#fff", marginBottom: 4 } }, "Portfolio exposure"),
        company.value != null && detailRow("Estimated value", `${formatNumber(company.value)} €`),
        company.pct != null && detailRow("Share of portfolio", `${Number(company.pct).toFixed(2)}%`),
        company.etfTicker && detailRow(`${getDisplayName(company.etfTicker)} holding`, `${Number(company.weight || 0).toFixed(2)}%`, true),
        h("div", { style: { fontSize: 11, color: "#636366", marginTop: 8 } },
          company.etfTicker
            ? "Estimated from the ETF's current portfolio value and published holding weight."
            : "Aggregated estimate from the current ETF holdings in your portfolio."
        )
      )
    )
  );
}