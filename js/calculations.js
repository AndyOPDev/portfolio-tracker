import { TICKER_MAP } from './config.js';

// P&L realizado histórico de activos vendidos y no incluidos en movements.json.
// Cambiar a 0 o retirar esta constante al incorporar los movimientos originales.
export const HISTORICAL_REALIZED_PL_EUR = 1434;

export function calcPortfolio(movements) {
  const map = {};
  let realizedPL = 0;
  let realizedProceeds = 0;

  const sortedMovements = movements
    .map((movement, index) => ({ movement, index }))
    .sort((a, b) => {
      const dateA = String(a.movement.date || '');
      const dateB = String(b.movement.date || '');
      const dateComparison = dateA.localeCompare(dateB);
      return dateComparison !== 0 ? dateComparison : a.index - b.index;
    })
    .map(({ movement }) => movement);

  sortedMovements.forEach(m => {
    const originalTicker = m.ticker;
    const displayTicker = TICKER_MAP[originalTicker] || originalTicker;
    const isBuy = m.way === "BUY";
    const isSell = m.way === "SELL";
    if (!isBuy && !isSell) return;
    const normalizedNotes = String(m.notes || "")
      .toLowerCase()
      .replace(/[-_]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const isTransfer = m.excludeFromPosition === true
      || (
        originalTicker === "BTC"
        && isSell
        && (
          normalizedNotes.includes("fee transfer")
          || normalizedNotes.includes("fee sent wallet")
          || normalizedNotes.includes("cold wallet")
          || normalizedNotes.includes("coldwallet")
          || normalizedNotes.includes("transfer")
        )
      );
    if (isTransfer) return;

    if (!map[originalTicker]) {
      map[originalTicker] = {
        originalTicker,
        displayTicker,
        units: 0,
        totalEur: 0,
        realizedPL: 0,
        realizedProceeds: 0,
        realizedCost: 0,
        soldUnits: 0
      };
    }
    const pos = map[originalTicker];

    let units = m.baseAmt;
    let eurSpent = m.quoteAmt;

    if (m.feeCur === originalTicker) {
      units = isBuy ? m.baseAmt - m.feeAmt : m.baseAmt + m.feeAmt;
    }
    if (m.feeCur === "EUR" && isBuy) {
      eurSpent = m.quoteAmt + m.feeAmt;
    }

    if (isBuy) {
      pos.totalEur += eurSpent;
      pos.units += units;
    } else if (isSell) {
      const avgPrice = pos.units > 0 ? pos.totalEur / pos.units : 0;
      const unitsDisposed = Math.min(Math.max(units, 0), pos.units);
      const costRemoved = avgPrice * unitsDisposed;
      const netProceeds = m.feeCur === "EUR"
        ? Math.max(m.quoteAmt - m.feeAmt, 0)
        : Math.max(m.quoteAmt, 0);
      const salePL = unitsDisposed > 0 ? netProceeds - costRemoved : 0;

      pos.units -= unitsDisposed;
      pos.totalEur -= costRemoved;
      pos.realizedPL += salePL;
      pos.realizedProceeds += netProceeds;
      pos.realizedCost = (pos.realizedCost || 0) + costRemoved;
      pos.soldUnits = (pos.soldUnits || 0) + unitsDisposed;
      realizedPL += salePL;
      realizedProceeds += netProceeds;
      if (pos.units < 0) pos.units = 0;
      if (pos.totalEur < 0) pos.totalEur = 0;
    }
  });

  const positions = Object.values(map)
    .filter(p => p.units > 0.000001)
    .map(p => ({
      ticker: p.displayTicker,
      originalTicker: p.originalTicker,
      units: p.units,
      avgPrice: p.units > 0 ? p.totalEur / p.units : 0,
      totalInvested: p.totalEur,
      realizedPL: p.realizedPL,
      realizedProceeds: p.realizedProceeds
    }));

  const closedPositions = Object.values(map)
    .filter(p => p.units <= 0.000001 && p.realizedProceeds > 0)
    .map(p => ({
      ticker: p.displayTicker,
      originalTicker: p.originalTicker,
      soldUnits: p.soldUnits || 0,
      realizedCost: p.realizedCost || 0,
      realizedProceeds: p.realizedProceeds,
      realizedPL: p.realizedPL
    }));

  return {
    positions,
    closedPositions,
    realizedPL: realizedPL + HISTORICAL_REALIZED_PL_EUR,
    realizedProceeds
  };
}

export function calcPositions(movements) {
  return calcPortfolio(movements).positions;
}