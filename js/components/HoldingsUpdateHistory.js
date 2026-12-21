const { createElement: h, useState } = React;

const ETF_TICKERS = ["XNAS", "EMRG", "VVSM"];
const STATUS_STYLES = {
  updated: { label: "Updated", color: "#30D158" },
  unchanged: { label: "No changes", color: "#30D158" },
  failed: { label: "Failed", color: "#FF375F" }
};

function formatRunTime(value) {
  if (!value) return "Unknown time";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("es-ES");
}

function countRecentProviderFailures(runs) {
  const failures = new Map();
  runs.forEach(run => {
    const failedProviders = new Set(
      Object.values(run.etfs || {}).flatMap(etf =>
        (etf.attempts || [])
          .filter(attempt => attempt.status === "failed" && attempt.provider)
          .map(attempt => attempt.provider)
      )
    );
    failedProviders.forEach(provider => failures.set(provider, (failures.get(provider) || 0) + 1));
  });
  return [...failures.entries()].sort((a, b) => b[1] - a[1]);
}

function consecutiveFailures(ticker, runs) {
  let count = 0;
  for (const run of runs) {
    if (run.etfs?.[ticker]?.status !== "failed") break;
    count += 1;
  }
  return count;
}

function etfStatusRow(ticker, item, runs, compact = false) {
  const status = STATUS_STYLES[item?.status] || STATUS_STYLES.failed;
  const failedDays = consecutiveFailures(ticker, runs);
  const fallbackUsed = item?.status !== "failed"
    && (item?.attempts || []).some(attempt => attempt.status === "failed");
  const details = [];

  if (item?.provider) details.push(`Via ${item.provider}`);
  if (item?.as_of) details.push(`Holdings as of ${item.as_of}`);
  if (fallbackUsed) details.push("Fallback used");
  if (failedDays > 1) details.push(`${failedDays} consecutive failed runs`);

  return h("div", {
    key: ticker,
    style: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "flex-start",
      gap: 12,
      padding: compact ? "9px 0" : "10px 12px",
      borderBottom: compact ? "1px solid #2C2C2E" : "none",
      background: compact ? "transparent" : "#242426",
      borderRadius: compact ? 0 : 10
    }
  },
    h("div", { style: { minWidth: 0 } },
      h("div", { style: { fontSize: 12, fontWeight: 700, color: "#fff" } }, ticker),
      details.length > 0 && h("div", {
        style: {
          marginTop: 4,
          fontSize: 10,
          lineHeight: 1.4,
          color: fallbackUsed || failedDays > 1 ? "#FF9F0A" : "#8E8E93",
          overflowWrap: "anywhere"
        }
      }, details.join(" · "))
    ),
    h("div", {
      style: {
        flexShrink: 0,
        fontSize: 11,
        fontWeight: 600,
        color: status.color,
        textAlign: "right"
      }
    }, status.label)
  );
}

export function HoldingsUpdateHistory({ history, error }) {
  const [expanded, setExpanded] = useState(false);
  const runs = Array.isArray(history?.runs) ? history.runs : [];
  const latestRun = runs[0];
  const providerFailures = countRecentProviderFailures(runs);

  return h("div", { style: { marginTop: 12, borderTop: "1px solid #2C2C2E", paddingTop: 10 } },
    h("button", {
        type: "button",
        "aria-expanded": expanded,
        "aria-controls": "holdings-update-history-content",
        onClick: () => setExpanded(!expanded),
        style: {
          border: "none",
          borderRadius: 8,
          padding: "6px 9px",
          background: "#2C2C2E",
          color: "#0A84FF",
          fontSize: 10,
          fontWeight: 600,
          whiteSpace: "nowrap"
        }
    }, expanded ? "Hide update history" : "View update history"),
    expanded && h("div", {
      id: "holdings-update-history-content",
      style: { marginTop: 12 }
    },
      h("div", {
        style: {
          fontSize: 13,
          fontWeight: 600,
          color: "#fff",
          marginBottom: 4
        }
      }, "Update history"),
      latestRun && h("div", { style: { marginBottom: 10, fontSize: 10, color: "#8E8E93" } },
        `Last run: ${formatRunTime(latestRun.completed_at || latestRun.started_at)}`
      ),
      error
        ? h("div", { style: { color: "#FF9F0A", fontSize: 12 } }, `Could not load update history: ${error}`)
        : !history
          ? h("div", { style: { color: "#8E8E93", fontSize: 12 } }, "Loading update history...")
          : !latestRun
            ? h("div", { style: { color: "#8E8E93", fontSize: 12 } }, "No update runs recorded yet.")
            : h("div", null,
                h("div", {
                  style: {
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
                    gap: 8
                  }
                }, ETF_TICKERS.map(ticker => etfStatusRow(ticker, latestRun.etfs?.[ticker], runs))),
                providerFailures.length > 0 && h("div", {
                  style: {
                    marginTop: 10,
                    padding: "9px 10px",
                    borderRadius: 8,
                    background: "#2C2418",
                    color: "#FF9F0A",
                    fontSize: 11,
                    lineHeight: 1.5
                  }
                },
                  `Provider failures in the last ${runs.length} run${runs.length === 1 ? "" : "s"}: `,
                  providerFailures.map(([provider, count]) => `${provider} (${count} run${count === 1 ? "" : "s"})`).join(" · ")
                ),
                h("div", { style: { marginTop: 14, borderTop: "1px solid #2C2C2E" } },
                  runs.map((run, index) => h("div", {
                    key: run.completed_at || run.started_at || index,
                    style: { paddingTop: 12, marginTop: 10, borderTop: index === 0 ? "none" : "1px solid #2C2C2E" }
                  },
                    h("div", { style: { marginBottom: 4, fontSize: 11, fontWeight: 600, color: "#D1D1D6" } },
                      formatRunTime(run.completed_at || run.started_at)
                    ),
                    ETF_TICKERS.map(ticker => {
                      const item = run.etfs?.[ticker];
                      return h("div", { key: ticker },
                        etfStatusRow(ticker, item, runs, true),
                        item?.attempts?.some(attempt => attempt.status === "failed")
                          && h("div", {
                            style: {
                              padding: "0 0 8px 8px",
                              color: "#8E8E93",
                              fontSize: 10,
                              lineHeight: 1.4,
                              overflowWrap: "anywhere"
                            }
                          }, item.attempts
                            .filter(attempt => attempt.status === "failed")
                            .map(attempt => `${attempt.provider}: ${attempt.error || "request failed"}`)
                            .join(" · "))
                      );
                    })
                  ))
                )
              )
    )
  );
}
