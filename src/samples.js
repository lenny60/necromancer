// Sample legacy programs, each with a plausible "AI-translated" JavaScript port that looks right.

export const SAMPLES = [
  {
    id: 'payroll',
    title: 'PAYROLL.CBL',
    era: '1979, rev. 1987',
    blurb: 'Weekly gross pay with overtime, a three-bracket tax and union dues.',
    cobol: `      *> PAYROLL.CBL  Weekly pay run.  Written 1979, revised 1987.
       IDENTIFICATION DIVISION.
       PROGRAM-ID. PAYROLL.
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01  HOURS-WORKED     PIC 9(3)V99.
       01  HOURLY-RATE      PIC 9(3)V99.
       01  UNION-MEMBER     PIC X.
           88  IS-UNION     VALUE "Y".
       01  REGULAR-HOURS    PIC 9(3)V99.
       01  OVERTIME-HOURS   PIC 9(3)V99 VALUE ZERO.
       01  GROSS-PAY        PIC 9(5)V99.
       01  TAX-RATE         PIC V999.
       01  TAX-AMOUNT       PIC 9(5)V99.
       01  UNION-DUES       PIC 9(3)V99 VALUE 12.50.
       01  NET-PAY          PIC S9(5)V99.
       PROCEDURE DIVISION.
       MAIN-PARA.
           ACCEPT HOURS-WORKED
           ACCEPT HOURLY-RATE
           ACCEPT UNION-MEMBER
           PERFORM CALC-GROSS
           PERFORM CALC-TAX
           PERFORM CALC-NET
           DISPLAY "GROSS " GROSS-PAY
           DISPLAY "TAX   " TAX-AMOUNT
           DISPLAY "NET   " NET-PAY
           STOP RUN.
       CALC-GROSS.
           IF HOURS-WORKED > 40
               MOVE 40 TO REGULAR-HOURS
               SUBTRACT 40 FROM HOURS-WORKED GIVING OVERTIME-HOURS
           ELSE
               MOVE HOURS-WORKED TO REGULAR-HOURS
           END-IF
           COMPUTE GROSS-PAY = REGULAR-HOURS * HOURLY-RATE
                             + OVERTIME-HOURS * HOURLY-RATE * 1.5.
       CALC-TAX.
           EVALUATE TRUE
               WHEN GROSS-PAY > 2000
                   MOVE .280 TO TAX-RATE
               WHEN GROSS-PAY > 800
                   MOVE .220 TO TAX-RATE
               WHEN OTHER
                   MOVE .120 TO TAX-RATE
           END-EVALUATE
           MULTIPLY GROSS-PAY BY TAX-RATE GIVING TAX-AMOUNT ROUNDED.
       CALC-NET.
           SUBTRACT TAX-AMOUNT FROM GROSS-PAY GIVING NET-PAY
           IF IS-UNION
               SUBTRACT UNION-DUES FROM NET-PAY
           END-IF.
`,
    port: `// PAYROLL, translated to JavaScript by an AI assistant.
// It reads well and passes a few spot checks. Is it the same program?
function port(input) {
  const hours = input.hoursWorked;
  const rate = input.hourlyRate;
  let regular = hours;
  let overtime = 0;
  if (hours > 40) {
    regular = 40;
    overtime = hours - 40;
  }
  const grossPay = Number((regular * rate + overtime * rate * 1.5).toFixed(2));

  let taxRate = 0.12;
  if (grossPay > 2000) taxRate = 0.28;
  else if (grossPay > 800) taxRate = 0.22;
  const taxAmount = Math.round(grossPay * taxRate * 100) / 100;

  let netPay = grossPay - taxAmount;
  if (input.unionMember === 'Y') netPay -= 12.5;
  return { grossPay, taxAmount, netPay };
}
`,
  },
  {
    id: 'shipping',
    title: 'SHIPRATE.CBL',
    era: '1991',
    blurb: 'Parcel charge by region and weight, with a heavy-parcel discount.',
    cobol: `      *> SHIPRATE.CBL  Parcel charges.  1991.
       IDENTIFICATION DIVISION.
       PROGRAM-ID. SHIPRATE.
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01  REGION       PIC XX.
       01  WEIGHT-KG    PIC 9(3)V9.
       01  BASE-RATE    PIC 9(3)V99.
       01  CHARGE       PIC 9(4)V99.
       PROCEDURE DIVISION.
           ACCEPT REGION
           ACCEPT WEIGHT-KG
           EVALUATE REGION
               WHEN "US"
                   MOVE 4.50 TO BASE-RATE
               WHEN "CA"
               WHEN "MX"
                   MOVE 7.25 TO BASE-RATE
               WHEN OTHER
                   MOVE 15.00 TO BASE-RATE
           END-EVALUATE
           IF WEIGHT-KG > 20.0
               COMPUTE CHARGE ROUNDED = BASE-RATE * 20
                   + (WEIGHT-KG - 20) * BASE-RATE * 0.75
           ELSE
               COMPUTE CHARGE ROUNDED = BASE-RATE * WEIGHT-KG
           END-IF
           DISPLAY "CHARGE " CHARGE
           STOP RUN.
`,
    port: `// SHIPRATE, translated to JavaScript by an AI assistant.
function port(input) {
  const rates = { US: 4.5, CA: 7.25, MX: 7.25 };
  const base = rates[input.region.trim()] ?? 15;
  const w = input.weightKg;
  const charge = w > 20 ? base * 20 + (w - 20) * base * 0.75 : base * w;
  return { charge: Math.round(charge * 100) / 100 };
}
`,
  },
  {
    id: 'loan',
    title: 'LOANCALC.CBL',
    era: '1983',
    blurb: 'Monthly loan schedule: payment, total interest and final balance.',
    cobol: `      *> LOANCALC.CBL  Simple loan schedule.  1983.
       IDENTIFICATION DIVISION.
       PROGRAM-ID. LOANCALC.
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01  PRINCIPAL        PIC 9(7)V99.
       01  ANNUAL-RATE      PIC 99V999.
       01  TERM-MONTHS      PIC 999.
       01  MONTHLY-RATE     PIC V9(8).
       01  BALANCE          PIC S9(7)V99.
       01  INTEREST         PIC 9(7)V99.
       01  TOTAL-INTEREST   PIC 9(7)V99 VALUE ZERO.
       01  PAYMENT          PIC 9(7)V99.
       01  MONTH-NO         PIC 999.
       PROCEDURE DIVISION.
           ACCEPT PRINCIPAL
           ACCEPT ANNUAL-RATE
           ACCEPT TERM-MONTHS
           IF TERM-MONTHS = ZERO
               MOVE 1 TO TERM-MONTHS
           END-IF
           COMPUTE MONTHLY-RATE = ANNUAL-RATE / 1200
           DIVIDE PRINCIPAL BY TERM-MONTHS GIVING PAYMENT ROUNDED
           MOVE PRINCIPAL TO BALANCE
           PERFORM VARYING MONTH-NO FROM 1 BY 1
                   UNTIL MONTH-NO > TERM-MONTHS
               COMPUTE INTEREST ROUNDED = BALANCE * MONTHLY-RATE
               ADD INTEREST TO TOTAL-INTEREST
               SUBTRACT PAYMENT FROM BALANCE
           END-PERFORM
           DISPLAY "PAYMENT  " PAYMENT
           DISPLAY "INTEREST " TOTAL-INTEREST
           DISPLAY "BALANCE  " BALANCE
           STOP RUN.
`,
    port: `// LOANCALC, translated to JavaScript by an AI assistant.
function port(input) {
  const principal = input.principal;
  const term = input.termMonths || 1;
  const monthlyRate = input.annualRate / 1200;
  const payment = Math.round((principal / term) * 100) / 100;
  let balance = principal;
  let totalInterest = 0;
  for (let month = 1; month <= term; month++) {
    totalInterest += Math.round(balance * monthlyRate * 100) / 100;
    balance -= payment;
  }
  return { payment, totalInterest, balance };
}
`,
  },
];
