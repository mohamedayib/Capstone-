# Project: CampusLedger

## Problem
University students manage lump-sum semester stipends, HELB disbursements, and irregular allowances across dozens of small daily expenses (cafeteria meals, matatu fares, printing, and data bundles). Mainstream budgeting apps assume salaried monthly paychecks, while phone notes are tedious and quickly abandoned—leading to mid-semester shortfalls.

## Solution
CampusLedger is a mobile-first single-page web app that lets students log expenses in under 10 seconds, tracks spending against campus category caps (with 80% and 100% alerts), converts foreign-currency stipends into KES using live exchange rates, and computes a real-time **Safe-to-Spend Daily Limit** based on remaining funds and days left in the semester.

## Data
- **Local JSON (`data/presets.json`)**: Kenyan student spending categories and a one-click sample semester dataset.
- **Browser `localStorage`**: Private, offline-resilient persistence for user budgets and expenses.
- **Live FX APIs (Frankfurter / Open ER API)**: Free, no-key exchange rates for converting USD, EUR, and GBP stipends to KES.

## Features (MoSCoW)
- **Must:** Semester budget & Safe-to-Spend daily calculator, 10-second expense logger & filterable ledger with 80%/100% category alerts, live stipend currency converter with Loading/Success/Error UI states and `aria-live`.
- **Should:** One-click CSV export, sample semester data loader, visual category progress bars.
- **Could:** Dark/light theme toggle.
- **Won't:** User accounts, backend servers, cloud databases, direct M-Pesa Daraja/bank APIs.