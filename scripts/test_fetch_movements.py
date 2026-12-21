import csv
import io
from contextlib import redirect_stdout
import unittest
from unittest.mock import patch

from fetch_movements import fetch_movements_from_sheets, normalize_sheet_date


class MockResponse:
    def __init__(self, text):
        self.text = text

    def raise_for_status(self):
        pass


class FetchMovementsTests(unittest.TestCase):
    def test_normalizes_sheet_dates_and_rejects_missing_dates(self):
        self.assertEqual(normalize_sheet_date("2026-12-21"), "2026-12-21")
        self.assertEqual(normalize_sheet_date("21/12/2026"), "2026-12-21")
        with self.assertRaisesRegex(ValueError, "missing date"):
            normalize_sheet_date("")

    @patch("fetch_movements.requests.get")
    def test_skips_invalid_date_and_duplicate_rows_with_report(self, get):
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(["Date", "Way", "Base amount", "Base currency", "Base type", "Quote amount",
                         "Quote currency", "Exchange", "Sent/Received from", "Sent to",
                         "Fee amount", "Fee currency", "Broker", "Notes"])
        valid_row = ["2026-12-21", "BUY", "2", "XNAS", "ETF", "20", "EUR", "", "", "", "0", "EUR", "", ""]
        writer.writerow(valid_row)
        writer.writerow(["", "SELL", "1", "XNAS", "ETF", "10", "EUR", "", "", "", "0", "EUR", "", ""])
        writer.writerow(valid_row)
        get.return_value = MockResponse(output.getvalue())

        with redirect_stdout(io.StringIO()):
            movements, issues = fetch_movements_from_sheets()

        self.assertEqual(len(movements), 1)
        self.assertEqual(movements[0]["date"], "2026-12-21")
        self.assertEqual(len(issues), 2)
        self.assertIn("missing date", issues[0]["message"])
        self.assertIn("duplicate", issues[1]["message"])

    @patch("fetch_movements.requests.get")
    def test_marks_fee_sent_wallet_btc_sales_as_transfers(self, get):
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(["Date", "Way", "Base amount", "Base currency", "Base type", "Quote amount",
                         "Quote currency", "Exchange", "Sent/Received from", "Sent to",
                         "Fee amount", "Fee currency", "Broker", "Notes"])
        writer.writerow(["2026-12-21", "SELL", "0.000015", "BTC", "Crypto", "1.42", "EUR",
                         "", "", "", "0", "EUR", "", "Fee-Sent Wallet"])
        writer.writerow(["2026-12-21", "SELL", "0.00002", "BTC", "Crypto", "2.00", "EUR",
                         "", "", "", "0", "EUR", "", "Regular sale"])
        get.return_value = MockResponse(output.getvalue())

        with redirect_stdout(io.StringIO()):
            movements, issues = fetch_movements_from_sheets()

        self.assertEqual(issues, [])
        self.assertTrue(movements[0]["excludeFromPosition"])
        self.assertFalse(movements[1]["excludeFromPosition"])


if __name__ == "__main__":
    unittest.main()
