      *> SHIPPING.CBL - Regional parcel pricing
       IDENTIFICATION DIVISION.
       PROGRAM-ID. SHIPPING.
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
                   + (WEIGHT-KG - 20) * BASE-RATE * .75
           ELSE
               COMPUTE CHARGE ROUNDED = BASE-RATE * WEIGHT-KG
           END-IF
           DISPLAY "CHARGE " CHARGE
           STOP RUN.
