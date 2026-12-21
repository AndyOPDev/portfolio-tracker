import { fmt, pct, formatNumber } from '../utils.js';

const { createElement: h } = React;

export function MetricCards({ totalValue, totalInvested, totalPL, totalPLPct, realizedPL, hasLivePrices, livePricesLoading, livePricesError }) {
  const isPositive = totalPL >= 0;
  const isRealizedPositive = realizedPL >= 0;
  const isMobile = window.innerWidth < 768;
  const showMobileRealized = !isMobile || Math.abs(realizedPL) >= 0.005;
  
  // Determinar qué mostrar en el indicador de actualización
  let statusText = null;
  let statusColor = null;
  
  if (livePricesLoading) {
    statusText = "⟳ Updating...";
    statusColor = "#FF9F0A";
  } else if (livePricesError && !hasLivePrices) {
    statusText = "Using daily prices";
    statusColor = "#636366";
  }

  return h("div", {
    style: {
      padding: isMobile ? "0 0 16px" : "0 16px 16px"
    }
  },
    h("div", {
      style: {
        background: "#1C1C1E",
        borderRadius: 16,
        padding: "20px 16px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "center",
        textAlign: "center",
        position: "relative"
      }
    },
      // Status indicator in top-right corner
      statusText && h("div", { 
        style: { 
          position: "absolute", 
          top: 12, 
          right: 16, 
          fontSize: 10, 
          color: statusColor,
          fontFamily: "monospace"
        } 
      }, 
        statusText
      ),
      
      h("div", { style: { fontSize: 12, color: "#636366", marginBottom: 4 } }, "Total Worth"),
      h("div", { style: { fontSize: 36, fontWeight: 700, color: "#fff", letterSpacing: -0.5 } }, 
        `${formatNumber(totalValue)} €`
      ),
      
      h("div", {
        style: {
          display: "grid",
          gridTemplateColumns: isMobile
            ? (showMobileRealized ? "repeat(2, minmax(0, 1fr))" : "1fr")
            : "repeat(3, minmax(0, 1fr))",
          gap: isMobile ? 14 : 12,
          width: "100%",
          marginTop: 16,
          paddingTop: 14,
          borderTop: "1px solid #2C2C2E",
          textAlign: "left"
        }
      },
        h("div", null,
          h("div", { style: { fontSize: 11, color: "#636366", marginBottom: 5 } }, "Total invested"),
          h("div", { style: { fontSize: isMobile ? 15 : 17, fontWeight: 600, color: "#fff" } }, `${formatNumber(totalInvested)} €`)
        ),
        showMobileRealized && h("div", { style: {
          textAlign: isMobile ? "right" : "center",
          gridColumn: isMobile ? "2" : "auto"
        } },
          h("div", { style: { fontSize: 11, color: "#636366", marginBottom: 5 } }, "Realized P&L"),
          h("div", { style: { fontSize: isMobile ? 15 : 17, fontWeight: 700, color: isRealizedPositive ? "#30D158" : "#FF375F" } },
            `${realizedPL >= 0 ? "+" : "-"}${formatNumber(Math.abs(realizedPL))} €`
          )
        ),
        h("div", { style: {
          textAlign: isMobile ? "left" : "right",
          gridColumn: isMobile ? "1 / -1" : "auto",
          borderTop: isMobile ? "1px solid #2C2C2E" : "none",
          paddingTop: isMobile ? 12 : 0
        } },
          h("div", { style: {
            display: "flex",
            flexDirection: isMobile ? "row" : "column",
            justifyContent: isMobile ? "space-between" : "flex-end",
            alignItems: isMobile ? "center" : "flex-end",
            gap: 8
          } },
            h("div", null,
              h("div", { style: { fontSize: 11, color: "#636366", marginBottom: 5 } }, "Total P&L")
            ),
            h("div", { style: { display: "flex", justifyContent: "flex-end", alignItems: "center", flexWrap: "wrap", gap: 6 } },
            h("span", {
              style: {
                fontSize: isMobile ? 15 : 17,
                fontWeight: 700,
                color: isPositive ? "#30D158" : "#FF375F"
              }
            }, `${totalPL >= 0 ? "+" : "-"}${formatNumber(Math.abs(totalPL))} €`),
            h("span", {
              style: {
                background: isPositive ? "rgba(48, 209, 88, 0.15)" : "rgba(255, 55, 95, 0.15)",
                borderRadius: 8,
                padding: "3px 7px",
                fontSize: 12,
                fontWeight: 600,
                color: isPositive ? "#30D158" : "#FF375F"
              }
            }, pct(totalPLPct))
            )
          )
        )
      )
    )
  );
}