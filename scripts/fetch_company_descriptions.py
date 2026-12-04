import argparse
import difflib
import importlib
import json
import logging
import re
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Callable


ROOT_DIR = Path(__file__).resolve().parents[1]
UNDERLYING_FILE = ROOT_DIR / "data" / "underlying.json"
OUTPUT_FILE = ROOT_DIR / "data" / "company_info.json"
EXCLUDED_TICKERS = {"BTC", "USD", "--"}
DEFAULT_LIMIT = 100
DEFAULT_DELAY_SECONDS = 1.0
DEFAULT_RETRY_DAYS = 7
YAHOO_TICKER_MAP = {
    "SMSN": "005930.KS",
    "HYNIX": "000660.KS",
    "TENCENT": "0700.HK",
    "ALIBABA": "9988.HK",
}
TICKER_LOOKUP_LOCATIONS = {
    "united states",
    "united states of america",
    "us",
    "usa",
    "europe",
    "united kingdom",
    "uk",
    "netherlands",
    "spain",
    "poland",
    "czech republic",
    "greece",
    "hungary",
    "turkey",
}
NAME_MATCH_THRESHOLD = 0.55
LOGGER = logging.getLogger("company_descriptions")


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def parse_timestamp(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return parsed.replace(tzinfo=timezone.utc) if parsed.tzinfo is None else parsed
    except (TypeError, ValueError):
        return None


def normalize_company_name(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", value.lower()).strip()


def company_name_similarity(expected_name: str, candidate_name: str) -> float:
    expected = normalize_company_name(expected_name)
    candidate = normalize_company_name(candidate_name)
    if not expected or not candidate:
        return 0.0

    sequence_score = difflib.SequenceMatcher(None, expected, candidate).ratio()
    expected_words = set(expected.split())
    candidate_words = set(candidate.split())
    shared_words = expected_words & candidate_words
    word_score = len(shared_words) / max(len(expected_words), 1)
    return max(sequence_score, word_score)


def get_company_description(yfinance, ticker: str) -> str:
    info = yfinance.Ticker(ticker).get_info()
    description = info.get("longBusinessSummary") or info.get("description") or ""
    return " ".join(str(description).split())


def search_description_by_name(yfinance, ticker: str, company_name: str) -> tuple[str, str]:
    try:
        search = yfinance.Search(
            company_name,
            max_results=10,
            news_count=0,
            lists_count=0,
            include_cb=False,
        )
        quotes = search.quotes or []
    except Exception as error:
        LOGGER.info("Name search failed for %s (%s): %s", ticker, company_name, error)
        return "", ""

    candidates = []
    for quote in quotes:
        yahoo_ticker = str(quote.get("symbol") or "").strip()
        if not yahoo_ticker:
            continue
        quote_type = str(quote.get("quoteType") or "").upper()
        if quote_type and quote_type not in {"EQUITY", "STOCK"}:
            continue
        candidate_name = quote.get("longname") or quote.get("shortname") or ""
        similarity = company_name_similarity(company_name, str(candidate_name))
        if similarity >= NAME_MATCH_THRESHOLD:
            candidates.append((similarity, yahoo_ticker))

    for _, yahoo_ticker in sorted(candidates, reverse=True):
        try:
            description = get_company_description(yfinance, yahoo_ticker)
            if description:
                return description, yahoo_ticker
        except Exception as error:
            LOGGER.info("Description lookup failed for search result %s: %s", yahoo_ticker, error)

    return "", ""


def fetch_business_description(
    ticker: str,
    company_name: str,
    location: str = "",
) -> tuple[str, str]:
    yfinance = importlib.import_module("yfinance")
    normalized_location = normalize_company_name(location)
    if normalized_location not in TICKER_LOOKUP_LOCATIONS:
        return search_description_by_name(yfinance, ticker, company_name)

    yahoo_tickers = [YAHOO_TICKER_MAP[ticker]] if ticker in YAHOO_TICKER_MAP else []
    if ticker not in yahoo_tickers:
        yahoo_tickers.append(ticker)

    for yahoo_ticker in yahoo_tickers:
        try:
            description = get_company_description(yfinance, yahoo_ticker)
            if description:
                return description, yahoo_ticker
        except Exception as error:
            LOGGER.info("Direct lookup failed for %s: %s", yahoo_ticker, error)

    return search_description_by_name(yfinance, ticker, company_name)


def load_json(path: Path, default: dict) -> dict:
    if not path.exists():
        return default
    with path.open("r", encoding="utf-8") as file:
        return json.load(file)


def write_json_atomically(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = path.with_suffix(path.suffix + ".tmp")
    with temporary_path.open("w", encoding="utf-8") as file:
        json.dump(data, file, indent=2, ensure_ascii=False)
        file.write("\n")
    temporary_path.replace(path)


def update_company_descriptions(
    underlying_path: Path = UNDERLYING_FILE,
    output_path: Path = OUTPUT_FILE,
    limit: int = DEFAULT_LIMIT,
    delay_seconds: float = DEFAULT_DELAY_SECONDS,
    retry_days: int = DEFAULT_RETRY_DAYS,
    description_fetcher: Callable[[str, str, str], tuple[str, str]] = fetch_business_description,
    now: datetime | None = None,
) -> dict[str, int]:
    current_time = now or utc_now()
    current_time_iso = current_time.isoformat(timespec="seconds")
    underlying_data = load_json(underlying_path, {})
    companies = underlying_data.get("underlying", [])
    if not isinstance(companies, list):
        raise ValueError("underlying.json must contain an 'underlying' list")

    cached_data = load_json(output_path, {"companies": {}})
    cached_companies = cached_data.get("companies", {})
    if not isinstance(cached_companies, dict):
        cached_companies = {}

    current_companies = {}
    for company in companies:
        ticker = str(company.get("ticker") or "").strip().upper()
        if not ticker or ticker in EXCLUDED_TICKERS:
            continue
        current_companies[ticker] = company

    due_companies = []
    for ticker, company in sorted(
        current_companies.items(),
        key=lambda item: float(item[1].get("value") or 0),
        reverse=True,
    ):
        cached = cached_companies.get(ticker, {})
        has_description = bool(str(cached.get("description") or "").strip())
        if has_description:
            continue

        checked_at = parse_timestamp(cached.get("checked_at"))
        if checked_at and current_time - checked_at < timedelta(days=retry_days):
            continue
        due_companies.append((ticker, company, cached))

    if limit > 0:
        due_companies = due_companies[:limit]

    results = {
        "checked": 0,
        "added": 0,
        "without_description": 0,
        "remaining": max(0, len(current_companies) - len(cached_companies)),
    }

    for index, (ticker, company, cached) in enumerate(due_companies):
        LOGGER.info("Fetching description for %s (%s/%s)", ticker, index + 1, len(due_companies))
        try:
            description, yahoo_ticker = description_fetcher(
                ticker,
                str(company.get("name") or cached.get("name") or ticker),
                str(company.get("location") or cached.get("location") or ""),
            )
            description = description.strip()
        except Exception as error:
            LOGGER.warning("Could not fetch %s: %s", ticker, error)
            description = ""
            yahoo_ticker = ""

        entry = {
            **cached,
            "name": company.get("name") or cached.get("name") or ticker,
            "sector": company.get("sector") or cached.get("sector") or "",
            "location": company.get("location") or cached.get("location") or "",
            "description": description or cached.get("description", ""),
            "source": "Yahoo Finance" if description else cached.get("source", "Yahoo Finance"),
            "checked_at": current_time_iso,
        }

        if description:
            entry["updated_at"] = current_time_iso
            entry["yahoo_symbol"] = yahoo_ticker
            results["added"] += 1
        elif not entry["description"]:
            results["without_description"] += 1

        cached_companies[ticker] = entry
        results["checked"] += 1
        if delay_seconds > 0 and index < len(due_companies) - 1:
            time.sleep(delay_seconds)

    output_data = {
        "updated_at": current_time_iso if results["checked"] else cached_data.get("updated_at"),
        "companies": cached_companies,
    }
    write_json_atomically(output_path, output_data)
    results["remaining"] = sum(
        1
        for ticker in current_companies
        if not str(cached_companies.get(ticker, {}).get("description") or "").strip()
    )

    LOGGER.info(
        "Checked %(checked)s; added %(added)s; without description %(without_description)s; "
        "remaining %(remaining)s",
        results,
    )
    return results


def main() -> None:
    parser = argparse.ArgumentParser(description="Cache portfolio company descriptions from Yahoo Finance.")
    parser.add_argument("--limit", type=int, default=DEFAULT_LIMIT, help="Maximum lookups per run; 0 means no limit")
    parser.add_argument("--delay", type=float, default=DEFAULT_DELAY_SECONDS, help="Seconds between Yahoo Finance lookups")
    parser.add_argument("--retry-days", type=int, default=DEFAULT_RETRY_DAYS, help="Days before retrying a missing description")
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    try:
        update_company_descriptions(
            limit=args.limit,
            delay_seconds=args.delay,
            retry_days=args.retry_days,
        )
    except Exception:
        LOGGER.exception("Company description update failed")
        raise SystemExit(1)


if __name__ == "__main__":
    main()