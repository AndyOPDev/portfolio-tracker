// App.js
import { PRICES_URL, MOVEMENTS_URL, UNDERLYING_URL, HOLDINGS_URLS, HOLDINGS_UPDATE_HISTORY_URL, COMPANY_INFO_URL, WORKER_URL, COLORS, COMPANY_TICKER_ALIASES } from '../config.js';
import { getDisplayName, fmt, pct, formatNumber } from '../utils.js';
import { calcPortfolio } from '../calculations.js';
import { MetricCards } from './MetricCards.js';
import { DashboardTab } from './DashboardTab.js';
import { DistributionTab } from './DistributionTab.js';
import { UnderlyingTab } from './UnderlyingTab.js';
import { AssetDetail } from './AssetDetail.js';
import { CompanyDetail } from './CompanyDetail.js';
import { getTickerColor } from '../config.js';
import { DataQualityAlert } from './DataQualityAlert.js';
import { parseHoldingsAsOf, validateHoldingsCsv, validateMovements } from '../dataValidation.js';

const { createElement: h, useState, useEffect, useCallback } = React;

const HOLDING_TICKERS = ["XNAS", "EMRG", "VVSM"];
const WARNING_HOLDINGS_DAYS = 4;
const STALE_HOLDINGS_DAYS = 7;

function getHoldingsAgeDays(date) {
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const asOfUtc = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.max(0, Math.floor((todayUtc - asOfUtc) / (24 * 60 * 60 * 1000)));
}

function getHoldingsStatus(ageDays) {
  if (ageDays >= STALE_HOLDINGS_DAYS) return "stale";
  if (ageDays >= WARNING_HOLDINGS_DAYS) return "aging";
  return "fresh";
}

async function fetchHoldingsFreshness(ticker) {
  try {
    const url = `${HOLDINGS_URLS[ticker]}?t=${Date.now()}`;
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error(`${ticker} holdings HTTP ${response.status}`);

    const text = await response.text();
    const date = parseHoldingsAsOf(text);
    if (!date) throw new Error(`${ticker} holdings have no valid as_of date`);

    const ageDays = getHoldingsAgeDays(date);
    return {
      ticker,
      date,
      ageDays,
      status: getHoldingsStatus(ageDays),
      csvText: text,
      issues: validateHoldingsCsv(text, ticker)
    };
  } catch (error) {
    console.error(`Could not read ${ticker} holdings freshness:`, error);
    return {
      ticker,
      date: null,
      ageDays: null,
      status: "unavailable",
      error: error.message,
      issues: [`${ticker}: holdings data could not be validated (${error.message})`]
    };
  }
}

export function App() {
  const [tab, setTab] = useState("Dashboard");
  const [tabDirection, setTabDirection] = useState(0);
  const [prices, setPrices] = useState({});
  const [movementRecords, setMovementRecords] = useState([]);
  const [positions, setPositions] = useState([]);
  const [realizedPL, setRealizedPL] = useState(0);
  const [closedPositions, setClosedPositions] = useState([]);
  const [dataQualityIssues, setDataQualityIssues] = useState([]);
  const [holdingsFreshness, setHoldingsFreshness] = useState(
    HOLDING_TICKERS.map(ticker => ({ ticker, date: null, ageDays: null, status: "loading" }))
  );
  const [holdingsCsv, setHoldingsCsv] = useState({});
  const [holdingsUpdateHistory, setHoldingsUpdateHistory] = useState(null);
  const [holdingsUpdateHistoryError, setHoldingsUpdateHistoryError] = useState(null);
  const [underlying, setUnderlying] = useState([]);
  const [underlyingSource, setUnderlyingSource] = useState({ totalValue: 0, updated: null });
  const [companyInfo, setCompanyInfo] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [lastGitHubUpdate, setLastGitHubUpdate] = useState(null);
  
  // Estado para navegación a detalles del activo
  const [selectedAsset, setSelectedAsset] = useState(null);
  const [selectedCompany, setSelectedCompany] = useState(null);
  
  // Precios en vivo
  const [livePrices, setLivePrices] = useState({});
  const [livePricesLoading, setLivePricesLoading] = useState(false);
  const [livePricesError, setLivePricesError] = useState(false);
  const [hasLivePrices, setHasLivePrices] = useState(false);
  const [lastLiveUpdate, setLastLiveUpdate] = useState(null);

  // Obtener precios en vivo con caché en app (60 segundos)
  const fetchLivePrices = useCallback(async () => {
    const now = Date.now();
    const timeSinceLastUpdate = lastLiveUpdate ? (now - lastLiveUpdate) / 1000 : null;
    
    if (lastLiveUpdate && timeSinceLastUpdate < 60) {
      return;
    }
    
    setLivePricesLoading(true);
    setLivePricesError(false);
    
    const tickers = ['XNAS', 'VVSM', 'BTC'];
    const results = {};
    let hasError = false;
    
    for (let i = 0; i < tickers.length; i++) {
      const ticker = tickers[i];
      try {
        if (i > 0) {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
        
        console.log(`📡 Fetching ${ticker} from worker...`);
        const response = await fetch(`${WORKER_URL}/price?ticker=${ticker}`);
        if (response.ok) {
          const data = await response.json();
          if (data.price) {
            results[ticker] = {
              price: data.price,
              change: data.change,
              changePercent: data.changePercent,
              live: true
            };
            console.log(`✅ ${ticker}: €${data.price}`);
          } else {
            console.warn(`⚠️ ${ticker}: No price in response`);
            hasError = true;
          }
        } else {
          console.warn(`⚠️ ${ticker}: HTTP ${response.status}`);
          hasError = true;
        }
      } catch (error) {
        console.error(`❌ Error fetching ${ticker}:`, error.message);
        hasError = true;
      }
    }
    
    if (Object.keys(results).length > 0) {
      setLivePrices(results);
      setHasLivePrices(true);
      setLastLiveUpdate(Date.now());
      console.log("💾 [CACHE SAVE] Saved live prices, next update available after 60 seconds");
    }
    if (hasError) {
      setLivePricesError(true);
    }
    setLivePricesLoading(false);
  }, [lastLiveUpdate]);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [pricesRes, movsRes, undRes] = await Promise.all([
        fetch(`${PRICES_URL}?t=${Date.now()}`, { cache: "no-store" }),
        fetch(`${MOVEMENTS_URL}?t=${Date.now()}`, { cache: "no-store" }),
        fetch(`${UNDERLYING_URL}?t=${Date.now()}`, { cache: "no-store" })
      ]);

      if (!pricesRes.ok) throw new Error(`Prices HTTP ${pricesRes.status}`);
      if (!movsRes.ok) throw new Error(`Movements HTTP ${movsRes.status}`);
      if (!undRes.ok) throw new Error(`Underlying HTTP ${undRes.status}`);
      const lastModified = pricesRes.headers.get('last-modified');
      const gitHubDate = lastModified ? new Date(lastModified) : null;
      setLastGitHubUpdate(gitHubDate);

      const pricesData = await pricesRes.json();
      const movsData = await movsRes.json();
      const underlyingData = await undRes.json();
      const freshness = await Promise.all(HOLDING_TICKERS.map(fetchHoldingsFreshness));
      const previewStaleHoldings = new URLSearchParams(window.location.search).get('previewStaleHoldings') === '1';
      setHoldingsCsv(Object.fromEntries(
        freshness.filter(item => item.csvText).map(({ ticker, csvText }) => [ticker, csvText])
      ));
      setHoldingsFreshness(previewStaleHoldings
        ? [
            { ticker: 'XNAS', date: new Date(2026, 11, 13), ageDays: 8, status: "stale" },
            { ticker: 'EMRG', date: new Date(2026, 11, 10), ageDays: 11, status: "stale" },
            { ticker: 'VVSM', date: new Date(2026, 11, 18), ageDays: 3, status: "fresh" }
          ]
        : freshness.map(({ csvText, ...item }) => item));

      const priceMap = {};
      (pricesData.precios || []).forEach(({ ticker, precio, moneda }) => {
        if (ticker) {
          priceMap[ticker.toUpperCase().trim()] = { precio: parseFloat(precio) || 0, moneda: moneda || "EUR" };
        }
      });

      setPrices(priceMap);
      setMovementRecords(movsData.movements || []);
      const portfolio = calcPortfolio(movsData.movements || []);
      setPositions(portfolio.positions);
      setRealizedPL(portfolio.realizedPL);
      setClosedPositions(portfolio.closedPositions);
      setUnderlying(underlyingData.underlying || []);
      setUnderlyingSource({
        totalValue: underlyingData.total_value || 0,
        updated: underlyingData.updated || null
      });
      setDataQualityIssues([
        ...freshness.flatMap(item => item.issues || []),
        ...validateMovements(movsData.movements, movsData.validation_issues, pricesData.precios)
      ]);

      console.log(`✅ Data loaded: ${Object.keys(priceMap).length} prices, ${(movsData.movements || []).length} movements`);
    } catch (e) {
      console.error("Error fetching data:", e);
      setError(e.message);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchAll();
    fetchLivePrices();
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch(`${HOLDINGS_UPDATE_HISTORY_URL}?t=${Date.now()}`, { cache: "no-store" })
      .then(response => {
        if (!response.ok) throw new Error(`Update history HTTP ${response.status}`);
        return response.json();
      })
      .then(history => {
        if (!cancelled) {
          setHoldingsUpdateHistory(history);
          setHoldingsUpdateHistoryError(null);
        }
      })
      .catch(error => {
        console.error("Could not load ETF update history:", error);
        if (!cancelled) setHoldingsUpdateHistoryError(error.message);
      });

    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!selectedAsset && !selectedCompany) return;

    const handleKeyDown = (event) => {
      if (event.key !== "Escape") return;

      if (selectedCompany) setSelectedCompany(null);
      else if (selectedAsset) setSelectedAsset(null);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedAsset, selectedCompany]);

  useEffect(() => {
    let cancelled = false;
    fetch(`${COMPANY_INFO_URL}?t=${Date.now()}`)
      .then(response => {
        if (!response.ok) throw new Error(`Company info HTTP ${response.status}`);
        return response.json();
      })
      .then(data => {
        if (!cancelled) setCompanyInfo(data.companies || {});
      })
      .catch(error => console.warn("Could not load company descriptions:", error));

    return () => { cancelled = true; };
  }, []);

  // Enriquecer posiciones con precio (prioridad: live > static)
  const enriched = positions.map(p => {
    const livePrice = livePrices[p.ticker];
    const staticPrice = prices[p.originalTicker?.trim().toUpperCase()] || {};
    
    let currentPrice, isLive;
    if (p.ticker === 'EMRG') {
      currentPrice = staticPrice.precio || 0;
      isLive = false;
    } else {
      currentPrice = livePrice?.price || staticPrice.precio || 0;
      isLive = !!livePrice?.price;
    }
    
    const currentValue = currentPrice * p.units;
    const pl = currentValue - p.totalInvested;

    return {
      ...p,
      currentPrice,
      currentValue,
      pl,
      plPct: p.totalInvested > 0 ? (pl / p.totalInvested) * 100 : 0,
      color: getTickerColor(p.ticker),
      isLive
    };
  });

  const totalValue = enriched.reduce((s, p) => s + (p.currentValue || 0), 0);
  const totalInvested = enriched.reduce((s, p) => s + p.totalInvested, 0);
  const totalPL = totalValue - totalInvested;
  const totalPLPct = totalInvested > 0 ? (totalPL / totalInvested) * 100 : 0;

  const pieData = enriched
    .filter(p => p.currentValue > 0)
    .map(p => ({ name: getDisplayName(p.ticker), value: parseFloat(((p.currentValue / totalValue) * 100).toFixed(2)) }));

  const tabs = ["Dashboard", "Distribution", "Underlying"];
  const tabIndex = tabs.indexOf(tab);
  const selectTab = (nextTab) => {
    const nextIndex = tabs.indexOf(nextTab);
    if (nextIndex === tabIndex) return;

    setTabDirection(nextIndex > tabIndex ? 1 : -1);
    setTab(nextTab);
  };

  const cardStyle = { padding: "4px 16px", marginBottom: 12 };
  const cardFlatStyle = { padding: 16, marginBottom: 12 };
  const emptyCard = (msg) => h("div", { style: { ...cardFlatStyle, textAlign: "center", padding: "40px 20px", color: "#636366", fontSize: 15 } }, msg);
  const isMobile = window.innerWidth < 768;
  const tabBarStyle = {
    display: "flex",
    gap: isMobile ? 6 : 24,
    margin: "0 16px 16px",
    paddingTop: isMobile ? "max(24px, calc(env(safe-area-inset-top) + 8px))" : 0
  };
  const segBtn = (active) => ({
    flex: 1,
    padding: isMobile ? "9px 2px" : "8px 4px",
    border: "none",
    fontSize: 16,
    fontWeight: active ? 700 : 400,
    background: "transparent",
    color: active ? "#fff" : "#636366",
    transition: "color 0.2s ease, font-weight 0.2s ease",
    cursor: "pointer"
  });

  const companyTicker = selectedCompany?.ticker?.toUpperCase();
  const companyInfoTicker = COMPANY_TICKER_ALIASES[companyTicker] || companyTicker;
  const errorAlert = error && h("div", {
    style: { margin: "0 16px 12px", background: "#2C1A1A", borderRadius: 12, padding: "12px 14px", fontSize: 13, color: "#FF375F" }
  }, error);
  const dataQualityAlert = h(DataQualityAlert, { issues: dataQualityIssues });
  const metricCards = h(MetricCards, {
    totalValue,
    totalInvested,
    totalPL,
    totalPLPct,
    realizedPL,
    hasLivePrices,
    livePricesLoading,
    livePricesError
  });
  const exportData = {
    currency: "EUR",
    portfolio: {
      totalValue,
      totalInvested,
      unrealizedPL: totalPL,
      unrealizedPLPct: totalPLPct,
      realizedPL,
      positions: enriched.map(({
        ticker, originalTicker, units, avgPrice, totalInvested: invested, currentPrice, currentValue, pl, plPct: positionPLPct, realizedPL: positionRealizedPL, isLive
      }) => ({
        ticker,
        originalTicker,
        units,
        averagePrice: avgPrice,
        invested,
        currentPrice,
        currentValue,
        unrealizedPL: pl,
        unrealizedPLPct: positionPLPct,
        realizedPL: positionRealizedPL || 0,
        priceIsLive: isLive
      })),
      closedPositions
    },
    prices: {
      reference: prices,
      live: livePrices,
      liveUpdatedAt: lastLiveUpdate ? new Date(lastLiveUpdate).toISOString() : null,
      repositoryUpdatedAt: lastGitHubUpdate?.toISOString() || null,
      hasLivePrices,
      livePricesError
    },
    underlying: {
      totalValue: underlyingSource.totalValue,
      updatedAt: underlyingSource.updated,
      positions: underlying
    },
    holdingsFreshness,
    holdingsUpdateHistory,
    holdingsUpdateHistoryError,
    dataQualityIssues,
    movements: movementRecords,
    etfHoldingsCsv: holdingsCsv
  };

  return h("div", { style: { minHeight: "100vh" } },
    h("div", { key: "portfolio-page", style: { minHeight: "100vh", paddingBottom: 40, maxWidth: 1240, margin: "0 auto" } },
      !isMobile && errorAlert,
      !isMobile && dataQualityAlert,
      !isMobile && metricCards,
      h("div", { style: tabBarStyle },
        tabs.map(t => h("button", {
          key: t,
          type: "button",
          "aria-pressed": tab === t,
          onClick: () => selectTab(t),
          style: segBtn(tab === t)
        }, t))
      ),
      isMobile && errorAlert,
      isMobile && dataQualityAlert,
      h("div", { style: { padding: "0 16px", overflow: "hidden" } },
        h("div", {
          key: tab,
          className: tabDirection > 0 ? "tab-content-forward" : tabDirection < 0 ? "tab-content-backward" : ""
        },
          tab === "Dashboard" && isMobile && metricCards,
          tab === "Dashboard" && h(DashboardTab, {
            enriched,
            closedPositions,
            cardStyle,
            emptyCard,
            onSelectAsset: setSelectedAsset,
            holdingsFreshness,
            holdingsUpdateHistory,
            holdingsUpdateHistoryError,
            exportData,
            isLoading: loading
          }),
          tab === "Distribution" && h(DistributionTab, { enriched, totalValue, cardFlatStyle, emptyCard, underlying }),
          tab === "Underlying" && h(UnderlyingTab, { cardStyle, emptyCard, onSelectCompany: setSelectedCompany, onSelectAsset: setSelectedAsset, bitcoinAsset: enriched.find(p => p.ticker === "BTC") })
        )
      )
    ),
    selectedAsset && h(AssetDetail, {
      key: "asset-detail",
      asset: selectedAsset,
      onDismiss: () => setSelectedAsset(null),
      onSelectCompany: setSelectedCompany,
      totalPortfolioValue: totalValue,
      stackLevel: 0
    }),
    selectedCompany && h(CompanyDetail, {
      key: "company-detail",
      company: {
        ...selectedCompany,
        description: companyInfo[companyInfoTicker]?.description || ""
      },
      onDismiss: () => setSelectedCompany(null),
      stackLevel: selectedAsset ? 1 : 0
    })
  );
}