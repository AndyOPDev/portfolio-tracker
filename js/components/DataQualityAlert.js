const { createElement: h } = React;

export function DataQualityAlert({ issues }) {
  if (!issues?.length) return null;

  return h("div", {
    role: "alert",
    "aria-live": "assertive",
    style: {
      margin: "0 16px 12px",
      padding: "14px 16px",
      borderRadius: 12,
      border: "1px solid #6B3B2A",
      background: "#2C1A16",
      color: "#FF9F0A"
    }
  },
    h("div", { style: { fontSize: 14, fontWeight: 700, marginBottom: 6 } }, "Data needs attention"),
    h("div", { style: { fontSize: 12, color: "#E5B79C", marginBottom: 8 } },
      `${issues.length} data issue${issues.length === 1 ? "" : "s"} found. Check the source sheet or ETF holdings before relying on these figures.`
    ),
    h("ul", {
      style: {
        margin: 0,
        paddingLeft: 20,
        fontSize: 12,
        lineHeight: 1.5,
        overflowWrap: "anywhere"
      }
    }, issues.map((issue, index) => h("li", { key: `${index}-${issue}` }, issue)))
  );
}
