// App.js
import { PRICES_URL, MOVEMENTS_URL, UNDERLYING_URL, HOLDINGS_URLS, COMPANY_INFO_URL, WORKER_URL, COLORS, COMPANY_TICKER_ALIASES } from '../config.js';
import { getDisplayName, fmt, pct, formatNumber } from '../utils.js';
import { calcPortfolio } from '../calculations.js';
import { MetricCards } from './MetricCards.js';
import { DashboardTab } from './DashboardTab.js';
import { DistributionTab } from './DistributionTab.js';
import { UnderlyingTab } from './UnderlyingTab.js';
import { AssetDetail } from './AssetDetail.js';
import { CompanyDetail } from './CompanyDetail.js';
import { getTickerColor } from '../config.js';

const { createElement: h, useState, useEffect, useCallback } = React;

const STALE_HOLDINGS_DAYS = 7;

function parseHoldingsAsOf(text) {
  const lines = text.trim().split('\n');
  if (lines.length < 2) return null;

  const headers = lines[0].split(',').map(header => header.trim().replace(/"/g, '').toLowerCase());
  const asOfIndex = headers.findIndex(header => header === 'as_of' || header.includes('as of'));
  if (asOfIndex < 0) return null;

  const values = lines[1].match(/("([^"]|"")*"|[^,]+)/g) || [];
  const rawDate = (values[asOfIndex] || '').replace(/"/g, '').trim();
  if (!rawDate) return null;

  let match = rawDate.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (match) return new Date(match[3], match[2] - 1, match[1]);

  match = rawDate.match(/^(\d{1,2})[\/\-]([A-Za-z]{3})[\/\-](\d{4})$/);
  if (match) {
    const months = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
    const month = months[match[2].toLowerCase()];
    if (month !== undefined) return new Date(match[3], month, match[1]);
  }

  const usMatch = rawDate.match(/^([A-Za-z]{3})\s+(\d{1,2}),?\s+(\d{4})$/);
  if (usMatch) {
    const months = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
    const month = months[usMatch[1].toLowerCase()];
    if (month !== undefined) return new Date(usMatch[3], month, usMatch[2]);
  }

  const parsed = new Date(rawDate);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function App() {
  const [tab, setTab] = useState("Dashboard");
  const [tabDirection, setTabDirection] = useState(0);
  const [prices, setPrices] = useState({});
  const [positions, setPositions] = useState([]);
  const [realizedPL, setRealizedPL] = useState(0);
  const [closedPositions, setClosedPositions] = useState([]);
  const [staleHoldings, setStaleHoldings] = useState([]);
  const [holdingsAlertDismissed, setHoldingsAlertDismissed] = useState(false);
  const [underlying, setUnderlying] = useState([]);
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
      const [pricesRes, movsRes, undRes, xnasRes, emrgRes, vvsmRes] = await Promise.all([
        fetch(PRICES_URL),
        fetch(MOVEMENTS_URL),
        fetch(UNDERLYING_URL),
        fetch(HOLDINGS_URLS.XNAS),
        fetch(HOLDINGS_URLS.EMRG),
        fetch(HOLDINGS_URLS.VVSM)
      ]);

      if (!pricesRes.ok) throw new Error(`Prices HTTP ${pricesRes.status}`);
      if (!movsRes.ok) throw new Error(`Movements HTTP ${movsRes.status}`);
      if (!undRes.ok) throw new Error(`Underlying HTTP ${undRes.status}`);
      if (!xnasRes.ok) throw new Error(`XNAS holdings HTTP ${xnasRes.status}`);
      if (!emrgRes.ok) throw new Error(`EMRG holdings HTTP ${emrgRes.status}`);
      if (!vvsmRes.ok) throw new Error(`VVSM holdings HTTP ${vvsmRes.status}`);

      const lastModified = pricesRes.headers.get('last-modified');
      const gitHubDate = lastModified ? new Date(lastModified) : null;
      setLastGitHubUpdate(gitHubDate);

      const pricesData = await pricesRes.json();
      const movsData = await movsRes.json();
      const underlyingData = await undRes.json();
      const holdingsText = await Promise.all([
        xnasRes.text(),
        emrgRes.text(),
        vvsmRes.text()
      ]);

      const stale = ['XNAS', 'EMRG', 'VVSM'].map((ticker, index) => {
        const date = parseHoldingsAsOf(holdingsText[index]);
        if (!date) return null;

        const ageInDays = Math.floor((Date.now() - date.getTime()) / (24 * 60 * 60 * 1000));
        return ageInDays >= STALE_HOLDINGS_DAYS
          ? { ticker, date, ageInDays }
          : null;
      }).filter(Boolean);
      const previewStaleHoldings = new URLSearchParams(window.location.search).get('previewStaleHoldings') === '1';
      setStaleHoldings(previewStaleHoldings
        ? [
            { ticker: 'XNAS', date: new Date(2026, 11, 13), ageInDays: 8 },
            { ticker: 'EMRG', date: new Date(2026, 11, 10), ageInDays: 11 }
          ]
        : stale);

      const priceMap = {};
      (pricesData.precios || []).forEach(({ ticker, precio, moneda }) => {
        if (ticker) {
          priceMap[ticker.toUpperCase().trim()] = { precio: parseFloat(precio) || 0, moneda: moneda || "EUR" };
        }
      });

      setPrices(priceMap);
      const portfolio = calcPortfolio(movsData.movements || []);
      setPositions(portfolio.positions);
      setRealizedPL(portfolio.realizedPL);
      setClosedPositions(portfolio.closedPositions);
      setUnderlying(underlyingData.underlying || []);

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

  const cardStyle = { background: "#1C1C1E", borderRadius: 16, padding: "4px 16px", marginBottom: 12 };
  const cardFlatStyle = { background: "#1C1C1E", borderRadius: 16, padding: 16, marginBottom: 12 };
  const rowStyle = (border) => ({ display: "flex", alignItems: "center", padding: "13px 0", borderBottom: border ? "0.5px solid #2C2C2E" : "none" });
  const emptyCard = (msg) => h("div", { style: { ...cardFlatStyle, textAlign: "center", padding: "40px 20px", color: "#636366", fontSize: 15 } }, msg);
  const segBtn = (active) => ({ position: "relative", zIndex: 1, flex: 1, padding: "8px 4px", border: "none", borderRadius: 10, fontSize: 13, fontWeight: active ? 600 : 400, background: "transparent", color: active ? "#fff" : "#636366", transition: "color 0.2s ease, font-weight 0.2s ease", cursor: "pointer" });

  const companyTicker = selectedCompany?.ticker?.toUpperCase();
  const companyInfoTicker = COMPANY_TICKER_ALIASES[companyTicker] || companyTicker;

  return h("div", { style: { minHeight: "100vh" } },
    h("div", { key: "portfolio-page", style: { minHeight: "100vh", paddingBottom: 40, maxWidth: 1240, margin: "0 auto" } },
      error && h("div", { style: { margin: "0 16px 12px", background: "#2C1A1A", borderRadius: 12, padding: "12px 14px", fontSize: 13, color: "#FF375F" } }, error),
      staleHoldings.length > 0 && !holdingsAlertDismissed && h("div", {
        role: "alert",
        style: {
          margin: "0 16px 12px",
          background: "#2C2418",
          border: "1px solid #5C4A25",
          borderRadius: 12,
          padding: "12px 14px",
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 12,
          color: "#FF9F0A",
          fontSize: 13
        }
      },
        h("div", null,
          h("div", { style: { fontWeight: 700, marginBottom: 4 } }, "Holdings may be outdated"),
          h("div", { style: { color: "#D7C58F", lineHeight: 1.4 } },
            staleHoldings.map(item =>
              `${item.ticker}: ${item.ageInDays} days since ${item.date.toLocaleDateString("es-ES")}`
            ).join(" · ")
          )
        ),
        h("button", {
          type: "button",
          "aria-label": "Cerrar alerta",
          onClick: () => setHoldingsAlertDismissed(true),
          style: { border: "none", background: "transparent", color: "#FF9F0A", fontSize: 18, lineHeight: 1, cursor: "pointer", padding: 0 }
        }, "×")
      ),
      h(MetricCards, {
        totalValue,
        totalInvested,
        totalPL,
        totalPLPct,
        realizedPL,
        hasLivePrices,
        livePricesLoading,
        livePricesError
      }),
      h("div", { style: { position: "relative", display: "flex", background: "#1C1C1E", borderRadius: 12, padding: 3, margin: "0 16px 16px" } },
        h("div", {
          className: "tab-indicator",
          "aria-hidden": "true",
          style: {
            position: "absolute",
            top: 3,
            bottom: 3,
            left: 3,
            width: "calc((100% - 6px) / 3)",
            borderRadius: 10,
            background: "#2C2C2E",
            boxShadow: "0 1px 4px rgba(0,0,0,0.5)",
            transform: `translateX(${tabIndex * 100}%)`
          }
        }),
        tabs.map(t => h("button", {
          key: t,
          type: "button",
          "aria-pressed": tab === t,
          onClick: () => selectTab(t),
          style: segBtn(tab === t)
        }, t))
      ),
      h("div", { style: { padding: "0 16px", overflow: "hidden" } },
        h("div", {
          key: tab,
          className: tabDirection > 0 ? "tab-content-forward" : tabDirection < 0 ? "tab-content-backward" : ""
        },
          tab === "Dashboard" && h(DashboardTab, { enriched, closedPositions, cardStyle, rowStyle, emptyCard, onSelectAsset: setSelectedAsset }),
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