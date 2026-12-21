import { fmt, pct, formatNumber } from '../utils.js';

const { createElement: h, useEffect, useRef, useState } = React;

export function MetricCards({ totalValue, totalInvested, totalPL, totalPLPct, realizedPL, hasLivePrices, livePricesLoading, livePricesError }) {
  const [showInvested, setShowInvested] = useState(false);
  const totalWorthRef = useRef(null);
  const isPositive = totalPL >= 0;
  const isRealizedPositive = realizedPL >= 0;
  const isMobile = window.innerWidth < 768;
  const showMobileRealized = !isMobile || Math.abs(realizedPL) >= 0.005;

  useEffect(() => {
    if (!showInvested) return;

    const closeOnOutsideClick = (event) => {
      if (!totalWorthRef.current?.contains(event.target)) {
        setShowInvested(false);
      }
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setShowInvested(false);
    };

    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [showInvested]);
  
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

  const totalWorthContent = h("span", {
    style: { display: "flex", flexDirection: "column", alignItems: "center" }
  },
    h("span", { style: { display: "block", fontSize: 12, color: "#636366", marginBottom: 4 } }, "Total Worth"),
    h("span", { style: { display: "block", fontSize: 36, fontWeight: 700, color: "#fff", letterSpacing: -0.5 } },
      `${formatNumber(totalValue)} €`
    )
  );
  const totalWorth = isMobile
    ? h("div", { ref: totalWorthRef, style: { position: "relative", zIndex: showInvested ? 5 : 0 } },
        h("button", {
          type: "button",
          "aria-label": "Total Worth. Show total invested",
          "aria-expanded": showInvested,
          "aria-controls": "total-invested-popup",
          onClick: () => setShowInvested(!showInvested),
          style: {
            display: "block",
            border: "none",
            background: "transparent",
            color: "inherit",
            padding: 0,
            cursor: "pointer",
            fontFamily: "inherit",
            textAlign: "center"
          }
        }, totalWorthContent),
        showInvested && h("div", {
          id: "total-invested-popup",
          role: "region",
          "aria-label": "Total invested",
          style: {
            position: "absolute",
            top: "calc(100% + 10px)",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 1,
            minWidth: 180,
            padding: "12px 16px",
            border: "1px solid #2C2C2E",
            borderRadius: 12,
            background: "#1C1C1E",
            boxShadow: "0 8px 24px rgba(0, 0, 0, 0.4)",
            textAlign: "left"
          }
        },
          h("div", { style: { fontSize: 11, color: "#8E8E93", marginBottom: 4 } }, "Total invested"),
          h("div", { style: { fontSize: 16, fontWeight: 600, color: "#fff" } }, `${formatNumber(totalInvested)} €`)
        )
      )
    : totalWorthContent;

  return h("div", {
    style: {
      padding: isMobile ? "0 0 16px" : "0 16px 16px"
    }
  },
    h("div", {
      style: {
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
      
      totalWorth,
      
      h("div", {
        style: {
          display: "grid",
          gridTemplateColumns: isMobile
            ? (showMobileRealized ? "repeat(2, minmax(0, 1fr))" : "1fr")
            : "repeat(3, minmax(0, 1fr))",
          gap: isMobile ? 14 : 12,
          width: "100%",
          marginTop: isMobile && showInvested ? 76 : 16,
          paddingTop: 14,
          borderTop: "1px solid #2C2C2E",
          textAlign: "left"
        }
      },
        !isMobile && h("div", null,
          h("div", { style: { fontSize: 11, color: "#636366", marginBottom: 5 } }, "Total invested"),
          h("div", { style: { fontSize: 17, fontWeight: 600, color: "#fff" } }, `${formatNumber(totalInvested)} €`)
        ),
        showMobileRealized && h("div", { style: {
          textAlign: isMobile ? "left" : "center",
          gridColumn: isMobile ? "1" : "auto"
        } },
          h("div", { style: { fontSize: 11, color: "#636366", marginBottom: 5 } }, "Realized P&L"),
          h("div", { style: { fontSize: isMobile ? 15 : 17, fontWeight: 700, color: isRealizedPositive ? "#30D158" : "#FF375F" } },
            `${realizedPL >= 0 ? "+" : "-"}${formatNumber(Math.abs(realizedPL))} €`
          )
        ),
        h("div", { style: {
          textAlign: "right",
          gridColumn: isMobile ? (showMobileRealized ? "2" : "1 / -1") : "auto"
        } },
          h("div", { style: { fontSize: 11, color: "#636366", marginBottom: 5 } }, "Total P&L"),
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
  );
}