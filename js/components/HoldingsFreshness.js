import { HoldingsUpdateHistory } from './HoldingsUpdateHistory.js';

const { createElement: h, useState } = React;

const STATUS_STYLES = {
  fresh: { color: "#30D158", label: "Fresh" },
  aging: { color: "#FF9F0A", label: "Getting old" },
  stale: { color: "#FF375F", label: "Outdated" },
  unavailable: { color: "#8E8E93", label: "Unavailable" },
  loading: { color: "#8E8E93", label: "Checking..." }
};

export function HoldingsFreshness({ items, history, historyError }) {
  const [expanded, setExpanded] = useState(false);
  const isMobile = window.innerWidth < 768;

  return h("section", {
    "aria-label": "ETF holdings update status",
    style: {
      padding: "12px 0 0",
      margin: "0 16px 12px",
      borderTop: "1px solid #2C2C2E"
    }
  },
    h("button", {
      type: "button",
      "aria-expanded": expanded,
      "aria-controls": expanded ? "holdings-freshness-content" : undefined,
      onClick: () => setExpanded(!expanded),
      style: {
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        width: "100%",
        border: "none",
        background: "transparent",
        padding: "4px 0 12px",
        textAlign: "left",
        fontSize: 14,
        fontWeight: 600,
        color: "#fff"
      }
    },
      h("span", null, "ETF holdings update"),
      h("span", { "aria-hidden": "true", style: { color: "#636366", fontSize: 18 } }, expanded ? "−" : "+")
    ),
    expanded && h("div", {
      id: "holdings-freshness-content",
      style: {
        display: "grid",
        gridTemplateColumns: isMobile ? "1fr" : "repeat(3, minmax(0, 1fr))",
        gap: 8
      }
    },
      items.map(item => {
        const status = STATUS_STYLES[item.status] || STATUS_STYLES.unavailable;
        const updatedText = item.date
          ? `As of ${item.date.toLocaleDateString("es-ES")}`
          : item.status === "loading" ? "Reading publication date..." : "No publication date available";
        const ageText = item.ageDays === null || item.ageDays === undefined
          ? item.error || ""
          : item.ageDays === 0 ? "Updated today" : `${item.ageDays} ${item.ageDays === 1 ? "day" : "days"} ago`;

        return h("div", {
          key: item.ticker,
          title: item.error || undefined,
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            minWidth: 0,
            padding: "10px 0 10px 10px",
            borderLeft: `3px solid ${status.color}`
          }
        },
          h("div", { style: { minWidth: 0 } },
            h("div", { style: { fontSize: 13, fontWeight: 700, color: "#fff" } }, item.ticker),
            h("div", {
              style: {
                marginTop: 3,
                fontSize: 11,
                color: "#8E8E93",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap"
              }
            }, updatedText)
          ),
          h("div", { style: { flexShrink: 0, textAlign: "right" } },
            h("div", { style: { fontSize: 11, fontWeight: 600, color: status.color } }, status.label),
            ageText && h("div", { style: { marginTop: 3, fontSize: 10, color: "#8E8E93" } }, ageText)
          )
        );
      })
    ),
    expanded && h(HoldingsUpdateHistory, { history, error: historyError })
  );
}
