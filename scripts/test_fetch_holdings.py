import json
import os
import tempfile
import unittest
from contextlib import redirect_stdout
from io import StringIO
from unittest.mock import patch

from fetch_holdings import main


class FetchHoldingsHistoryTests(unittest.TestCase):
    def test_records_updated_and_unchanged_runs(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            output_dir = os.path.join(temp_dir, "holdings")
            history_file = os.path.join(temp_dir, "holdings_update_history.json")
            holdings = [{
                "etf": "XNAS",
                "ticker": "AAPL",
                "name": "Apple",
                "weight_pct": 7.0,
                "sector": "Technology",
                "location": "United States",
                "as_of": "2026-12-20"
            }]

            def successful_fetch(ticker, urls, attempts):
                attempts.append({
                    "provider": "blackrock.com",
                    "method": "holdings download",
                    "status": "success"
                })
                return holdings

            with (
                patch("fetch_holdings.HOLDINGS_URLS", {"XNAS": ["https://blackrock.com/holdings.csv"]}),
                patch("fetch_holdings.OUTPUT_DIR", output_dir),
                patch("fetch_holdings.UPDATE_HISTORY_FILE", history_file),
                patch("fetch_holdings.fetch_etf_holdings", side_effect=successful_fetch),
                redirect_stdout(StringIO())
            ):
                self.assertEqual(main(), 0)
                self.assertEqual(main(), 0)

            with open(history_file, encoding="utf-8") as file:
                runs = json.load(file)["runs"]

            self.assertEqual(len(runs), 2)
            self.assertEqual(runs[0]["etfs"]["XNAS"]["status"], "unchanged")
            self.assertEqual(runs[1]["etfs"]["XNAS"]["status"], "updated")
            self.assertEqual(runs[0]["etfs"]["XNAS"]["provider"], "blackrock.com")

    def test_records_failure_without_overwriting_previous_holdings(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            output_dir = os.path.join(temp_dir, "holdings")
            os.makedirs(output_dir)
            holdings_file = os.path.join(output_dir, "XNAS_holdings.csv")
            original = b"previous holdings"
            with open(holdings_file, "wb") as file:
                file.write(original)

            history_file = os.path.join(temp_dir, "holdings_update_history.json")

            def failed_fetch(ticker, urls, attempts):
                attempts.append({
                    "provider": "blackrock.com",
                    "method": "holdings download",
                    "status": "failed",
                    "error": "HTTP 503"
                })
                return None

            with (
                patch("fetch_holdings.HOLDINGS_URLS", {"XNAS": ["https://blackrock.com/holdings.csv"]}),
                patch("fetch_holdings.OUTPUT_DIR", output_dir),
                patch("fetch_holdings.UPDATE_HISTORY_FILE", history_file),
                patch("fetch_holdings.fetch_etf_holdings", side_effect=failed_fetch),
                redirect_stdout(StringIO())
            ):
                self.assertEqual(main(), 1)

            with open(holdings_file, "rb") as file:
                self.assertEqual(file.read(), original)
            with open(history_file, encoding="utf-8") as file:
                run = json.load(file)["runs"][0]
            self.assertEqual(run["etfs"]["XNAS"]["status"], "failed")
            self.assertEqual(run["etfs"]["XNAS"]["attempts"][0]["error"], "HTTP 503")


if __name__ == "__main__":
    unittest.main()
