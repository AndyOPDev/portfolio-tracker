import argparse
import importlib
import json
import logging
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
DEFAULT_RETRY_DAYS = 30
DEFAULT_REFRESH_DAYS = 90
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


def fetch_business_description(ticker: str) -> str:
    yfinance = importlib.import_module("yfinance")
    info = yfinance.Ticker(ticker).get_info()
    description = info.get("longBusinessSummary") or info.get("description") or ""
    return " ".join(str(description).split())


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
    refresh_days: int = DEFAULT_REFRESH_DAYS,
    description_fetcher: Callable[[str], str] = fetch_business_description,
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

    missing_descriptions = []
    stale_descriptions = []
    for ticker, company in sorted(
        current_companies.items(),
        key=lambda item: float(item[1].get("value") or 0),
        reverse=True,
    ):
        cached = cached_companies.get(ticker, {})
        has_description = bool(str(cached.get("description") or "").strip())
        checked_at = parse_timestamp(cached.get("checked_at"))
        wait_days = refresh_days if has_description else retry_days
        if checked_at and current_time - checked_at < timedelta(days=wait_days):
            continue
        candidate = (ticker, company, cached, has_description)
        (stale_descriptions if has_description else missing_descriptions).append(candidate)

    due_companies = missing_descriptions + stale_descriptions

    if limit > 0:
        due_companies = due_companies[:limit]

    results = {
        "checked": 0,
        "added": 0,
        "refreshed": 0,
        "without_description": 0,
        "remaining": max(0, len(current_companies) - len(cached_companies)),
    }

    for index, (ticker, company, cached, had_description) in enumerate(due_companies):
        LOGGER.info("Fetching description for %s (%s/%s)", ticker, index + 1, len(due_companies))
        try:
            description = description_fetcher(ticker).strip()
        except Exception as error:
            LOGGER.warning("Could not fetch %s: %s", ticker, error)
            description = ""

        entry = {
            **cached,
            "name": company.get("name") or cached.get("name") or ticker,
            "sector": company.get("sector") or cached.get("sector") or "",
            "location": company.get("location") or cached.get("location") or "",
            "description": description or cached.get("description", ""),
            "source": "Yahoo Finance",
            "checked_at": current_time_iso,
        }

        if description:
            entry["updated_at"] = current_time_iso
            if had_description:
                results["refreshed"] += 1
            else:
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
        "Checked %(checked)s; added %(added)s; refreshed %(refreshed)s; "
        "without description %(without_description)s; remaining %(remaining)s",
        results,
    )
    return results


def main() -> None:
    parser = argparse.ArgumentParser(description="Cache portfolio company descriptions from Yahoo Finance.")
    parser.add_argument("--limit", type=int, default=DEFAULT_LIMIT, help="Maximum lookups per run; 0 means no limit")
    parser.add_argument("--delay", type=float, default=DEFAULT_DELAY_SECONDS, help="Seconds between Yahoo Finance lookups")
    parser.add_argument("--retry-days", type=int, default=DEFAULT_RETRY_DAYS, help="Days before retrying a missing description")
    parser.add_argument("--refresh-days", type=int, default=DEFAULT_REFRESH_DAYS, help="Days before refreshing a saved description")
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    try:
        update_company_descriptions(
            limit=args.limit,
            delay_seconds=args.delay,
            retry_days=args.retry_days,
            refresh_days=args.refresh_days,
        )
    except Exception:
        LOGGER.exception("Company description update failed")
        raise SystemExit(1)


if __name__ == "__main__":
    main()