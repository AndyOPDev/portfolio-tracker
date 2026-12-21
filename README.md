# portfolio-tracker
# Portfolio Tracker

[![GitHub license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![GitHub Actions](https://img.shields.io/badge/GitHub%20Actions-Active-brightgreen)](https://github.com/AndyOPDev/portfolio-tracker/actions)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-orange)](https://workers.cloudflare.com/)

> A personal portfolio tracker with real-time prices for cryptocurrencies and daily updates for ETFs. Built with React, GitHub Actions, and Cloudflare Workers.

## Features

- Real-time prices for Bitcoin (via Kraken API)
- 30-minute updates for ETFs (XNAS, VVSM)
- Daily portfolio calculations (P&L, allocation, underlying holdings)
- Responsive design (works on desktop and mobile)
- Interactive charts (donut and horizontal bar charts)
- Sortable tables with filtering (hide holdings below 0.25%)
- Automatic data refresh via GitHub Actions
- Cached responses to respect API rate limits

## Architecture

The system uses:
- GitHub Actions for scheduled data refresh (prices every 30 min, movements daily)
- Cloudflare Worker as a proxy for real-time prices (BTC from Kraken, ETFs from Yahoo)
- GitHub Pages to host the React app
- Google Sheets as the source for movement data (CSV export)

## Live Demo

Visit: https://andyopdev.github.io/portfolio-tracker/

Note: This is a personal portfolio tracker, so you'll see my assets. But you can use this as a template for your own!

## Tech Stack

- React 18: Frontend framework (CDN, no build)
- Chart.js: Donut and bar charts
- GitHub Actions: Automated data refresh
- Cloudflare Workers: Real-time price proxy
- Yahoo Finance: ETF price source
- Kraken API: Bitcoin price source
- Google Sheets: Movement input (CSV export)

## How to Use as a Template

This project is highly personalized for my portfolio, but you can easily adapt it for your own assets.

### Step 1: Fork the Repository

git clone https://github.com/AndyOPDev/portfolio-tracker.git
cd portfolio-tracker

### Step 2: Configure Your Movements

1. Create a Google Sheet with your transactions in this format:
   Columns: ticker, way, baseAmt, quoteAmt, feeAmt, feeCur, date
   Example: AAPL, BUY, 10, 1750.00, 1.50, EUR, 2024-01-15

2. Publish the sheet as CSV:
   File -> Share -> Publish to web
   Select the sheet and format "CSV"
   Copy the generated URL

3. Update scripts/fetch_movements.py with your URL:
   MOVEMENTS_URL = "https://docs.google.com/spreadsheets/d/e/YOUR_ID/pub?output=csv"

### Step 3: Configure Your Tickers

Edit js/config.js to add your tickers:

export const TICKER_NAMES = {
  "YOUR_TICKER": "Your Display Name",
};

export const TICKER_COLORS = {
  "YOUR_TICKER": "#0A84FF",
};

### Step 4: Update Price Sources

Edit the Cloudflare Worker to include your tickers:

const baseSymbols = {
  "XNAS": "XNAS",
  "VVSM": "VVSM",
  "YOUR_TICKER": "SYMBOL_BASE",
};

### Step 5: Deploy to GitHub Pages

git add .
git commit -m "My portfolio tracker"
git push origin main

Then enable GitHub Pages:
- Go to Settings -> Pages
- Source: "Deploy from branch"
- Branch: main -> / (root)
- Click Save

Your app will be available at: https://YOUR_USERNAME.github.io/portfolio-tracker/

## 📈 ETF Holdings

The app automatically fetches and processes ETF holdings data to calculate your **real portfolio breakdown**:
- **XNAS (iShares Nasdaq 100)**: Holdings fetched from iShares
- **VVSM (VanEck Semiconductor)**: Holdings fetched from VanEck
- Holdings are updated **daily** via GitHub Actions
- The underlying tab shows your actual exposure to individual stocks (e.g., how much AAPL, MSFT, etc. you own through ETFs)

## Data Structure

movements.json:

{
  "movements": [
    {
      "ticker": "XNAS",
      "way": "BUY",
      "baseAmt": 10,
      "quoteAmt": 468.60,
      "feeAmt": 1.50,
      "feeCur": "EUR",
      "date": "2025-06-02"
    }
  ]
}

prices.json:

{
  "precios": [
    { "ticker": "XNAS", "precio": 46.86, "moneda": "EUR" }
  ]
}

underlying.json:

{
  "underlying": [
    {
      "ticker": "AAPL",
      "name": "Apple Inc",
      "value": 1234.56,
      "pct": 12.3,
      "sector": "Technology",
      "location": "USA"
    }
  ],
  "total_value": 9876.54
}

## Data Validation

The dashboard displays a persistent warning when imported or ETF holdings data needs attention. It checks that each ETF's holding weights total 100% within 0.5 percentage points, reports duplicate holdings with the same ticker and company name, and flags missing/invalid holding tickers or weights. Negative cash/derivative weights and the `Other/Cash` residual row are allowed.

Movements imported from Google Sheets are checked for a valid date, ticker, transaction type, positive quantity and amount, non-negative fees, duplicate transactions, and a matching price. Invalid rows are excluded from calculations and recorded in `movements.json` under `validation_issues` so the app can show the source row and reason. If every imported row is invalid, the previous valid movements are retained while the warning is shown. Exact duplicate transactions are ignored after the first occurrence.

ETF update history is stored in `data/holdings_update_history.json` and keeps the last 30 runs. At the bottom of the Dashboard, the ETF holdings card has a button to reveal the latest run and prior results, including provider fallback failures. Failed downloads are recorded while preserving the previous holdings CSV; the GitHub Actions run still reports a final failure after pushing the history.

## GitHub Actions Workflows

- refresh_prices.yml: Every 30 minutes, updates prices.json (ETFs)
- daily_refresh.yml: Daily at 3:00 AM, updates movements.json, underlying.json, and ETF holdings
- update_company_info.yml: Weekly, fetches missing company descriptions

## Company Descriptions

Company descriptions are fetched from Yahoo Finance with `yfinance` and cached in `data/company_info.json` for the frontend. The weekly workflow retries every missing description on each run; existing descriptions are kept. US stocks are searched regardless of portfolio weight, while stocks in other countries are searched only when their portfolio weight in `underlying.json` is at least 0.25%. Stocks outside the United States and Europe are searched by company name first; US and European stocks are looked up by ticker first, with name search as a fallback. Search results are accepted only when the company name is a close match. Emerging Markets ticker aliases are mapped to the cached company entry in the UI. The resolved Yahoo symbol is stored with the description for auditing. Bitcoin and cash are excluded.

Run the updater manually with:

```bash
python scripts/fetch_company_descriptions.py
```

The updater processes all eligible companies without a per-run limit. It waits one second between Yahoo Finance lookups by default; use `--delay` to adjust this when running it manually.

## Cloudflare Worker

The worker handles real-time price fetching:
- BTC: Kraken API (real-time, no cache)
- XNAS, VVSM: Yahoo Finance with 5-minute cache
- Smart suffix selection: .DE during core hours (9-17:30 CET), .DU during extended hours

## Responsive Design

- Desktop: Full table view with all columns
- Mobile: Card-based layout with essential information

## Customization

### Colors

Edit js/config.js:

export const TICKER_COLORS = {
  "XNAS": "#0A84FF",
  "VVSM": "#30D158",
  "BTC": "#FF9F0A",
};

### Filters

In UnderlyingTab.js, adjust the minimum percentage:

const MIN_PERCENTAGE = 0.25; // Change to 0.5, 1.0, etc.

## Troubleshooting

### Prices not updating?
- Check GitHub Actions logs for errors
- Verify the Cloudflare Worker is running
- Check if Yahoo Finance is rate-limiting (wait 15-60 min)

### Movements not loading?
- Ensure Google Sheet is published as CSV
- Verify the URL in fetch_movements.py is correct
- Check if the sheet structure matches the expected format

### Underlying data missing?
- Run python scripts/calculate_underlying.py locally
- Check if ETF holdings files exist in data/holdings/

## License

MIT (c) Andy Hernández Salazar

## Acknowledgments

- Yahoo Finance for ETF data
- Kraken for Bitcoin prices
- Cloudflare for the worker proxy
- Chart.js for beautiful charts
- React for the UI

Built with love for portfolio tracking