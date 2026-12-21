import requests
import json
import os
import csv
import io
import math
from datetime import datetime

# ============================================
# CONFIGURACIÓN
# ============================================
# URL pública de tu hoja de movimientos (CSV)
MOVEMENTS_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vR1dG5xV9pm-btNHr2XxMUey0wTh6e-XmvcRfzZeKsgJorPXeCRd1kLjc7xCRaTm4vuRgFEf3xnJ5ex/pub?gid=40406962&single=true&output=csv"

OUTPUT_FILE = "data/movements.json"

def normalize_sheet_date(value):
    value = value.strip()
    if not value:
        raise ValueError("missing date")

    formats = ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%m/%d/%Y")
    for date_format in formats:
        try:
            return datetime.strptime(value, date_format).date().isoformat()
        except ValueError:
            continue

    raise ValueError(f"invalid date: {value}")

def parse_amount(value, field_name, allow_zero=False):
    try:
        amount = float(value.strip().replace(",", "."))
    except (AttributeError, ValueError):
        raise ValueError(f"invalid {field_name}")

    if not math.isfinite(amount) or amount < 0 or (amount == 0 and not allow_zero):
        requirement = "cannot be negative" if allow_zero else "must be greater than zero"
        raise ValueError(f"{field_name} {requirement}")

    return amount

def fetch_movements_from_sheets():
    """
    Obtiene movimientos desde Google Sheets CSV con el formato específico
    Columnas esperadas:
    Date, Way, Base amount, Base currency (name), Base type, Quote amount, 
    Quote currency, Exchange, Sent/Received from, Sent to, Fee amount, 
    Fee currency (name), Broker, Notes
    """
    try:
        print("📊 Obteniendo movimientos desde Google Sheets...")
        response = requests.get(MOVEMENTS_URL, timeout=30)
        response.raise_for_status()
        
        lines = list(csv.reader(io.StringIO(response.text)))
        if len(lines) < 2:
            print("⚠️ No hay datos en la hoja")
            return [], []
        
        # Saltar la primera línea (encabezados)
        movements = []
        validation_issues = []
        seen_movements = set()
        
        for i, values in enumerate(lines[1:], start=2):
            if not values or not any(value.strip() for value in values):
                continue

            # Mapear columnas según el orden de tu CSV
            # 0: Date, 1: Way, 2: Base amount, 3: Base currency, 4: Base type, 
            # 5: Quote amount, 6: Quote currency, ...
            # 10: Fee amount, 11: Fee currency
            
            try:
                # Extraer datos básicos
                date_raw = values[0].strip() if len(values) > 0 else ""
                way = values[1].strip().upper() if len(values) > 1 else ""
                
                # Solo procesar BUY/SELL
                if way not in ['BUY', 'SELL']:
                    continue
                
                # Cantidad base (acciones, BTC, etc.)
                base_amt_raw = values[2].strip() if len(values) > 2 else ""
                
                # El ticker está en "Base currency (name)" - columna 3
                ticker_raw = values[3].strip() if len(values) > 3 else ""
                
                # Mapear XNAS a ETF más legible o dejarlo como está
                # XNAS generalmente es un ETF, podemos dejarlo o cambiarlo
                ticker = ticker_raw.upper()
                
                # Quote amount (dinero invertido en EUR)
                quote_amt_raw = values[5].strip() if len(values) > 5 else ""
                
                # Fee amount y currency
                fee_amt_raw = values[10].strip() if len(values) > 10 else ""
                fee_amt = 0
                fee_cur = "EUR"
                if fee_amt_raw:
                    fee_amt = parse_amount(fee_amt_raw, "fee amount", allow_zero=True)
                if len(values) > 11 and values[11]:
                    fee_cur = values[11].strip()

                notes = values[13].strip() if len(values) > 13 else ""
                normalized_notes = " ".join(notes.lower().replace("_", " ").replace("-", " ").split())
                is_transfer = (
                    way == "SELL"
                    and ticker.upper() == "BTC"
                    and (
                        "fee transfer" in normalized_notes
                        or "fee sent wallet" in normalized_notes
                        or "cold wallet" in normalized_notes
                        or "coldwallet" in normalized_notes
                        or "transfer" in normalized_notes
                    )
                )
                
                row_errors = []
                try:
                    date = normalize_sheet_date(date_raw)
                except ValueError as error:
                    row_errors.append(str(error))
                if not ticker:
                    row_errors.append("missing ticker")
                try:
                    base_amt = parse_amount(base_amt_raw, "base amount")
                except ValueError as error:
                    row_errors.append(str(error))
                try:
                    quote_amt = parse_amount(quote_amt_raw, "quote amount")
                except ValueError as error:
                    row_errors.append(str(error))
                if row_errors:
                    validation_issues.extend({
                        "row": i,
                        "ticker": ticker or None,
                        "message": message
                    } for message in row_errors)
                    print(f"   ⚠️ Fila {i}: {', '.join(row_errors)}")
                    continue

                fingerprint = (
                    date, ticker, way, base_amt, quote_amt, fee_amt, fee_cur.strip().upper()
                )
                if fingerprint in seen_movements:
                    validation_issues.append({
                        "row": i,
                        "ticker": ticker,
                        "message": "possible duplicate transaction; row ignored"
                    })
                    print(f"   ⚠️ Fila {i}: posible movimiento duplicado; fila ignorada")
                    continue
                seen_movements.add(fingerprint)
                
                movement = {
                    "ticker": ticker,
                    "way": way,
                    "baseAmt": base_amt,
                    "quoteAmt": quote_amt,
                    "feeAmt": fee_amt,
                    "feeCur": fee_cur,
                    "date": date,
                    "notes": notes,
                    "excludeFromPosition": is_transfer
                }
                movements.append(movement)
                print(f"   ✅ Fila {i}: {ticker} - {way} - {base_amt} unidades - €{quote_amt}")
                
            except ValueError as e:
                validation_issues.append({
                    "row": i,
                    "ticker": ticker or None,
                    "message": str(e)
                })
                print(f"   ⚠️ Fila {i}: Error - {e}")
                continue
            except Exception as e:
                validation_issues.append({
                    "row": i,
                    "ticker": ticker or None,
                    "message": f"unexpected import error: {e}"
                })
                print(f"   ⚠️ Fila {i}: Error inesperado - {e}")
                continue
        
        print(f"\n📊 Resumen: {len(movements)} movimientos válidos, {len(validation_issues)} incidencias")
        return movements, validation_issues
        
    except Exception as e:
        print(f"❌ Error general: {e}")
        return [], []

def save_movements(movements, validation_issues=None):
    """Guarda movimientos en JSON"""
    os.makedirs(os.path.dirname(OUTPUT_FILE), exist_ok=True)
    
    data = {
        "movements": movements,
        "updated": datetime.now().isoformat(),
        "source": "google_sheets",
        "total_movements": len(movements),
        "validation_issues": validation_issues or []
    }
    
    with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
    
    print(f"\n💾 Movimientos guardados en {OUTPUT_FILE}")

def main():
    print("=" * 50)
    print("🔄 OBTENIENDO MOVIMIENTOS DESDE GOOGLE SHEETS")
    print("=" * 50)
    
    movements, validation_issues = fetch_movements_from_sheets()
    
    if movements or validation_issues:
        if not movements and validation_issues:
            try:
                with open(OUTPUT_FILE, "r", encoding="utf-8") as f:
                    movements = json.load(f).get("movements", [])
                print("⚠️ Se conservan los movimientos anteriores porque todas las filas nuevas son inválidas")
            except FileNotFoundError:
                movements = []
        save_movements(movements, validation_issues)
        if validation_issues:
            print(f"\n⚠️ {len(validation_issues)} incidencias de datos guardadas para mostrar en la app")
        print(f"\n✅ Total: {len(movements)} movimientos procesados")
    else:
        print("\n⚠️ No se obtuvieron movimientos")

if __name__ == "__main__":
    main()