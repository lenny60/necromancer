# Necromancer demo files

Each COBOL program has a deliberately naive JavaScript rewrite. The rewrites are plausible, but they do not preserve every modeled COBOL rule. They exist to demonstrate differential testing, not as examples of good migration code.

| COBOL | JavaScript replacement | Main behavior exposed | 500-case result, seed 1 |
|---|---|---|---:|
| `discount.cbl` | `discount-port.js` | COBOL truncation versus JavaScript rounding | 5 mismatches |
| `shipping.cbl` | `shipping-port.js` | exact decimal ROUNDED behavior and field overflow | 32 mismatches |
| `overtime.cbl` | `overtime-port.js` | intermediate-field truncation and overflow | 224 mismatches |
| `inventory.cbl` | `inventory-port.js` | an unsigned COBOL receiving field drops a negative sign | 226 mismatches |
| `tax.cbl` | `tax-port.js` | exact decimal rounding at bracket boundaries | 1 mismatch |

## How to use a pair

1. Download both files in one row.
2. Open https://lenny60.github.io/necromancer/.
3. Click **Test your own program**.
4. Click **Load .cbl** and choose the COBOL file.
5. Click **Load .js** and choose the matching `-port.js` file.
6. Open **Run one custom case** for a manual comparison.
7. Select 500 cases and seed 1, then click **Run full comparison**.
8. Download the audit report or migration bundle.

## Useful manual cases

### Discount

```text
SUBTOTAL = 0.10
MEMBER-FLAG = Y
```

COBOL truncates the 7.5% discount to the receiving field's two decimal places; the naive replacement rounds.

### Shipping

```text
REGION = MX
WEIGHT-KG = 30.0
```

This exercises a stacked `WHEN` and the heavy-parcel formula.

### Overtime

```text
HOURS-WORKED = 41.01
HOURLY-RATE = 10.01
```

This exposes differences caused by storing intermediate pay values in fixed two-decimal fields.

### Inventory

```text
STARTING-STOCK = 20
UNITS-SOLD = 25
```

The COBOL destination is unsigned in Necromancer's documented model, while JavaScript keeps a negative value.

### Tax

```text
INCOME = 50000.05
FILING-CODE = J
```

This explores a bracket boundary and exact decimal rounding.

## Scope reminder

Necromancer models a documented COBOL subset and selected compiler behaviors. These files are educational test fixtures, not production financial rules.
