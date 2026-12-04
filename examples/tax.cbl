      *> TAX.CBL - Simplified progressive income tax
       IDENTIFICATION DIVISION.
       PROGRAM-ID. TAXCALC.
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01  INCOME       PIC 9(7)V99.
       01  FILING-CODE  PIC X.
       01  TAX-RATE     PIC V999.
       01  TAX-AMOUNT   PIC 9(7)V99.
       01  NET-INCOME   PIC S9(7)V99.
       PROCEDURE DIVISION.
           ACCEPT INCOME
           ACCEPT FILING-CODE
           EVALUATE TRUE
               WHEN INCOME > 100000
                   MOVE .320 TO TAX-RATE
               WHEN INCOME > 50000
                   MOVE .220 TO TAX-RATE
               WHEN INCOME > 20000
                   MOVE .120 TO TAX-RATE
               WHEN OTHER
                   MOVE .050 TO TAX-RATE
           END-EVALUATE
           IF FILING-CODE = "J"
               SUBTRACT .020 FROM TAX-RATE
           END-IF
           MULTIPLY INCOME BY TAX-RATE GIVING TAX-AMOUNT ROUNDED
           SUBTRACT TAX-AMOUNT FROM INCOME GIVING NET-INCOME
           DISPLAY "TAX " TAX-AMOUNT
           DISPLAY "NET " NET-INCOME
           STOP RUN.
