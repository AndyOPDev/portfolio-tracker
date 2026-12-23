export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];

    if (character === '"') {
      if (quoted && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === "," && !quoted) {
      row.push(field);
      field = "";
    } else if (character === "\n" && !quoted) {
      row.push(field.replace(/\r$/, ""));
      if (row.some(value => value.trim())) rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }

  if (field || row.length) {
    row.push(field.replace(/\r$/, ""));
    if (row.some(value => value.trim())) rows.push(row);
  }

  return rows;
}

export function parseHoldingsAsOf(text) {
  const rows = parseCsv(text);
  if (rows.length < 2) return null;

  const headers = rows[0].map(header => header.replace(/^\uFEFF/, "").trim().toLowerCase());
  const asOfIndex = headers.findIndex(header => header === "as_of" || header.includes("as of"));
  const rawDate = rows[1][asOfIndex]?.trim();
  if (asOfIndex < 0 || !rawDate) return null;

  let match = rawDate.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (match) return new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]));

  match = rawDate.match(/^(\d{1,2})[/-]([A-Za-z]{3})[/-](\d{4})$/);
  if (match) {
    const months = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
    const month = months[match[2].toLowerCase()];
    if (month !== undefined) return new Date(Number(match[3]), month, Number(match[1]));
  }

  const usMatch = rawDate.match(/^([A-Za-z]{3})\s+(\d{1,2}),?\s+(\d{4})$/);
  if (usMatch) {
    const months = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
    const month = months[usMatch[1].toLowerCase()];
    if (month !== undefined) return new Date(Number(usMatch[3]), month, Number(usMatch[2]));
  }

  const parsed = new Date(rawDate);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function validateHoldingsCsv(text, etfTicker) {
  const rows = parseCsv(text);
  if (rows.length < 2) return [`${etfTicker}: holdings CSV is empty`];

  const headers = rows[0].map(header => header.replace(/^\uFEFF/, "").trim().toLowerCase());
  const tickerIndex = headers.indexOf("ticker");
  const nameIndex = headers.indexOf("name");
  const weightIndex = headers.indexOf("weight_pct");
  if (tickerIndex < 0 || weightIndex < 0) {
    return [`${etfTicker}: holdings CSV is missing ticker or weight_pct columns`];
  }

  const issues = [];
  const seen = new Set();
  let totalWeight = 0;
  let validWeightCount = 0;

  rows.slice(1).forEach((values, index) => {
    const rowNumber = index + 2;
    const ticker = (values[tickerIndex] || "").trim().toUpperCase();
    const name = nameIndex >= 0 ? (values[nameIndex] || "").trim().toUpperCase() : "";
    const rawWeight = (values[weightIndex] || "").trim().replace(",", ".");
    const weight = Number(rawWeight);

    const isCashOrResidual = /cash|other|derivative/i.test(name);
    if (!ticker || (ticker === "--" && !isCashOrResidual)) {
      issues.push(`${etfTicker} row ${rowNumber}: missing or unknown holding ticker`);
    } else {
      const identity = `${ticker}\u0000${name}`;
      if (seen.has(identity)) {
        issues.push(`${etfTicker}: duplicate holding ${ticker}${name ? ` (${name})` : ""}`);
      }
      seen.add(identity);
    }

    if (!rawWeight || !Number.isFinite(weight) || Math.abs(weight) > 100) {
      issues.push(`${etfTicker} row ${rowNumber}: invalid holding weight`);
    } else {
      totalWeight += weight;
      validWeightCount += 1;
    }
  });

  if (validWeightCount > 0 && Math.abs(totalWeight - 100) > 0.5) {
    issues.push(`${etfTicker}: holding weights add up to ${totalWeight.toFixed(2)}%, not 100%`);
  }

  return issues;
}

function isValidDate(value) {
  if (!value || !String(value).trim()) return false;
  const parsed = new Date(value);
  return !Number.isNaN(parsed.getTime());
}

export function validateMovements(movements, importedIssues, prices) {
  const issues = (Array.isArray(importedIssues) ? importedIssues : []).map(issue => {
    const row = issue?.row ? `Sheet row ${issue.row}: ` : "";
    const ticker = issue?.ticker ? ` (${issue.ticker})` : "";
    return `${row}${issue?.message || "Invalid movement"}${ticker}`;
  });
  const pricedTickers = new Set(
    (Array.isArray(prices) ? prices : [])
      .filter(price => Number(price?.precio) > 0)
      .map(price => String(price.ticker || "").trim().toUpperCase())
  );
  const unpricedTickers = new Set();
  const seenMovements = new Set();

  (Array.isArray(movements) ? movements : []).forEach((movement, index) => {
    const rowLabel = `Movement ${index + 1}`;
    const ticker = String(movement?.ticker || "").trim().toUpperCase();
    const way = String(movement?.way || "").trim().toUpperCase();
    const baseAmount = Number(movement?.baseAmt);
    const quoteAmount = Number(movement?.quoteAmt);
    const feeAmount = Number(movement?.feeAmt || 0);

    if (!ticker) issues.push(`${rowLabel}: missing ticker`);
    if (!isValidDate(movement?.date)) issues.push(`${rowLabel}${ticker ? ` (${ticker})` : ""}: missing or invalid date`);
    if (way !== "BUY" && way !== "SELL") issues.push(`${rowLabel}${ticker ? ` (${ticker})` : ""}: invalid transaction type`);
    if (!Number.isFinite(baseAmount) || baseAmount <= 0) issues.push(`${rowLabel}${ticker ? ` (${ticker})` : ""}: quantity must be greater than zero`);
    if (!Number.isFinite(quoteAmount) || quoteAmount <= 0) issues.push(`${rowLabel}${ticker ? ` (${ticker})` : ""}: total amount must be greater than zero`);
    if (!Number.isFinite(feeAmount) || feeAmount < 0) issues.push(`${rowLabel}${ticker ? ` (${ticker})` : ""}: fee cannot be negative`);

    if (ticker && !pricedTickers.has(ticker)) unpricedTickers.add(ticker);

    const fingerprint = JSON.stringify([
      String(movement?.date || "").trim(),
      ticker,
      way,
      baseAmount,
      quoteAmount,
      feeAmount,
      String(movement?.feeCur || "").trim().toUpperCase()
    ]);
    if (seenMovements.has(fingerprint)) {
      issues.push(`${rowLabel}${ticker ? ` (${ticker})` : ""}: possible duplicate transaction`);
    }
    seenMovements.add(fingerprint);
  });

  unpricedTickers.forEach(ticker => {
    issues.push(`Unknown or unpriced movement ticker: ${ticker}`);
  });

  return [...new Set(issues)];
}
