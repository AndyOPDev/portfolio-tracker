import { parseCsv } from '../dataValidation.js';
import { HOLDINGS_URLS } from '../config.js';

const { createElement: h, useState } = React;

function getUnderlyingDisplayPositions(items) {
  const underlying = [...items];
  const classA = underlying.find(item => item.ticker === "GOOGL");
  const classC = underlying.find(item => item.ticker === "GOOG");
  if (classA && classC) {
    underlying.push({
      ticker: "GOOGL+GOOG",
      name: "Alphabet Inc. (Class A + Class C)",
      value: classA.value + classC.value,
      pct: classA.pct + classC.pct,
      sector: classA.sector,
      location: classA.location,
      shareClasses: [
        { ticker: classA.ticker, value: classA.value, pct: classA.pct },
        { ticker: classC.ticker, value: classC.value, pct: classC.pct }
      ]
    });
    for (let index = underlying.length - 1; index >= 0; index -= 1) {
      if (underlying[index].ticker === "GOOGL" || underlying[index].ticker === "GOOG") {
        underlying.splice(index, 1);
      }
    }
  }
  return underlying;
}

function getSummaryData(data) {
  const underlying = getUnderlyingDisplayPositions(data.underlying.positions || []);
  const totalValue = data.portfolio.totalValue || 0;
  return {
    format: "portfolio-tracker-summary",
    version: 1,
    exportedAt: new Date().toISOString(),
    currency: data.currency,
    dataUpdatedAt: {
      prices: data.prices.repositoryUpdatedAt,
      underlying: data.underlying.updatedAt
    },
    portfolio: {
      totalValue: data.portfolio.totalValue,
      totalInvested: data.portfolio.totalInvested,
      unrealizedPL: data.portfolio.unrealizedPL,
      unrealizedPLPct: data.portfolio.unrealizedPLPct,
      realizedPL: data.portfolio.realizedPL,
      positions: data.portfolio.positions.map(position => ({
        ...position,
        portfolioWeightPct: totalValue > 0 ? position.currentValue / totalValue * 100 : 0
      })),
      closedPositions: data.portfolio.closedPositions
    },
    topUnderlying: underlying
      .sort((a, b) => b.value - a.value)
      .slice(0, 50)
      .map(item => ({
        ticker: item.ticker,
        name: item.name,
        value: item.value,
        portfolioWeightPct: item.pct,
        sector: item.sector,
        location: item.location,
        shareClasses: item.shareClasses
      }))
  };
}

function getSummaryText(summary) {
  const portfolio = summary.portfolio;
  const lines = [
    `Portfolio snapshot (${summary.exportedAt})`,
    `Total value: €${portfolio.totalValue.toFixed(2)}`,
    `Total invested: €${portfolio.totalInvested.toFixed(2)}`,
    `Unrealized P&L: €${portfolio.unrealizedPL.toFixed(2)} (${portfolio.unrealizedPLPct.toFixed(2)}%)`,
    `Realized P&L: €${portfolio.realizedPL.toFixed(2)}`,
    `Reference prices updated: ${summary.dataUpdatedAt.prices || "unknown"}`,
    `Underlying data updated: ${summary.dataUpdatedAt.underlying || "unknown"}`,
    "",
    "Positions:"
  ];

  portfolio.positions.forEach(position => {
    lines.push(`- ${position.ticker}: €${position.currentValue.toFixed(2)} (${position.portfolioWeightPct.toFixed(2)}%), ${position.units} units`);
  });
  if (portfolio.closedPositions.length) {
    lines.push("", "Closed positions:");
    portfolio.closedPositions.forEach(position => {
      lines.push(`- ${position.ticker}: €${position.realizedProceeds.toFixed(2)} proceeds, €${position.realizedPL.toFixed(2)} realized P&L`);
    });
  }
  lines.push("", "Top underlying holdings:");
  summary.topUnderlying.forEach(item => {
    lines.push(`- ${item.name} (${item.ticker}): €${item.value.toFixed(2)} (${item.portfolioWeightPct.toFixed(2)}%)`);
  });

  return lines.join("\n");
}

function parseHoldingsCsv(ticker, csvText) {
  if (!csvText) throw new Error(`${ticker} holdings data is unavailable. Refresh the app and try again.`);
  const [rawHeaders, ...rows] = parseCsv(csvText);
  if (!rawHeaders || rows.length === 0) throw new Error(`${ticker} holdings CSV is empty or invalid.`);

  const headers = rawHeaders.map(header => header.replace(/^\uFEFF/, "").trim());
  return rows.map(row => Object.fromEntries(
    headers.map((header, index) => [header, row[index]?.trim() || ""])
  ));
}

function createFile(content, filename, type) {
  return new File([content], filename, { type });
}

function downloadFile(file) {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = file.name;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  window.setTimeout(() => {
    anchor.remove();
    URL.revokeObjectURL(url);
  }, 1000);
}

export function ExportPortfolio({ data, isLoading }) {
  const [expanded, setExpanded] = useState(false);
  const [status, setStatus] = useState("");
  const isMobile = window.innerWidth < 768;

  const summary = getSummaryData(data);
  const summaryText = getSummaryText(summary);
  const date = new Date().toISOString().slice(0, 10);

  const handleSummary = async () => {
    setStatus("");
    if (!isMobile) {
      downloadFile(createFile(JSON.stringify(summary, null, 2), `portfolio-summary-${date}.json`, "application/json"));
      setStatus("Summary JSON downloaded.");
      return;
    }

    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard access is unavailable.");
      await navigator.clipboard.writeText(summaryText);
      setStatus("Summary copied. Paste it into your AI chat.");
    } catch (error) {
      downloadFile(createFile(summaryText, `portfolio-summary-${date}.txt`, "text/plain"));
      setStatus("Could not copy the summary; a text file was downloaded instead.");
    }
  };

  const handleFullExport = async () => {
    const confirmed = window.confirm(
      "The full export includes dated transactions, amounts, fees, and notes, which may reveal sensitive financial information. Continue?"
    );
    if (!confirmed) return;

    setStatus("");
    try {
      const fullExport = {
        format: "portfolio-tracker-full-export",
        version: 1,
        exportedAt: new Date().toISOString(),
        currency: data.currency,
        portfolio: data.portfolio,
        prices: data.prices,
        underlying: {
          ...data.underlying,
          sourcePositions: data.underlying.positions,
          positions: getUnderlyingDisplayPositions(data.underlying.positions || [])
        },
        etfHoldings: Object.keys(HOLDINGS_URLS).map(ticker => ({
          ticker,
          asOf: data.holdingsFreshness.find(item => item.ticker === ticker)?.date || null,
          holdings: parseHoldingsCsv(ticker, data.etfHoldingsCsv[ticker])
        })),
        holdingsFreshness: data.holdingsFreshness,
        holdingsUpdateHistory: data.holdingsUpdateHistory,
        holdingsUpdateHistoryError: data.holdingsUpdateHistoryError,
        dataQualityIssues: data.dataQualityIssues,
        movements: data.movements
      };
      const file = createFile(JSON.stringify(fullExport, null, 2), `portfolio-full-${date}.json`, "application/json");

      if (isMobile && navigator.share && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: "Portfolio data export",
            text: "Full portfolio export. Review the recipient before sharing."
          });
          setStatus("Portfolio file shared.");
        } catch (error) {
          if (error.name === "AbortError") {
            setStatus("Sharing canceled.");
            return;
          }
          downloadFile(file);
          setStatus("Sharing is unavailable; the full JSON was downloaded instead.");
        }
      } else {
        downloadFile(file);
        setStatus(isMobile
          ? "File sharing is not supported here; the full JSON was downloaded."
          : "Full JSON downloaded.");
      }
    } catch (error) {
      setStatus(error.message || "Could not create the full export.");
    }
  };

  return h("div", {
    style: {
      position: "relative",
      display: "flex",
      flexDirection: "column",
      alignItems: "flex-end",
      margin: "0 0 8px"
    }
  },
    h("button", {
      type: "button",
      "aria-expanded": expanded,
      "aria-controls": "portfolio-export-options",
      onClick: () => {
        setExpanded(!expanded);
        setStatus("");
      },
      style: {
        border: "none",
        background: "transparent",
        color: "#0A84FF",
        padding: "8px 0",
        fontSize: 13,
        fontWeight: 600
      },
      disabled: isLoading,
      title: isLoading ? "Portfolio data is loading" : undefined
    }, isLoading ? "Loading portfolio data…" : "Export portfolio"),
    expanded && h("div", {
      id: "portfolio-export-options",
      style: {
        display: "flex",
        flexDirection: "column",
        alignItems: "stretch",
        gap: 4,
        width: "min(280px, 100%)",
        padding: 8,
        border: "1px solid #2C2C2E",
        borderRadius: 10,
        background: "#1C1C1E"
      }
    },
      h("button", {
        type: "button",
        onClick: handleSummary,
        style: {
          border: "none",
          background: "transparent",
          color: "#fff",
          padding: "10px 8px",
          textAlign: "left",
          fontSize: 13
        }
      }, isMobile ? "Copy summary" : "Download summary JSON"),
      h("button", {
        type: "button",
        onClick: handleFullExport,
        style: {
          border: "none",
          background: "transparent",
          color: "#fff",
          padding: "10px 8px",
          textAlign: "left",
          fontSize: 13
        }
      }, isMobile ? "Share full JSON…" : "Download full JSON…"),
      status && h("div", {
        role: "status",
        style: {
          padding: "6px 8px",
          color: /could not|unavailable|invalid|empty|failed/i.test(status) ? "#FF9F0A" : "#8E8E93",
          fontSize: 11,
          lineHeight: 1.4
        }
      }, status)
    )
  );
}
