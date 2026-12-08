# CampusLedger

A mobile-first semester expenditure tracker and Safe-to-Spend daily allowance calculator built for university students.

**Live site:** `https://mohamedayib.github.io/Capstone-/`


## The Problem
University students stretch lump-sum semester stipends, HELB disbursements, and family allowances across dozens of daily micro-expenses like meals, matatu fares, printing, and mobile data. Mainstream finance apps are built for salaried monthly paychecks, and manual phone notes get abandoned within weeks, causing unexpected shortfalls before exams.

## Features
- Calculates a live **Safe-to-Spend Daily Limit** from remaining semester funds and days left until break
- Logs cash, M-Pesa, and card expenses in under 10 seconds with category filtering and 80%/100% cap alerts
- Converts USD, EUR, and GBP allowances into KES via live exchange rates with Loading, Success, and Offline/Error states
- Persists all data locally in `localStorage`, supports one-click CSV export, and includes a sample semester loader

## Tech Stack
HTML5 · Tailwind CSS v4 (CDN) · Custom CSS3 · Vanilla JavaScript (ES6+) · LocalStorage · Live FX API

## Run Locally
1. Clone the repo: `git clone https://github.com/mohamedayib/Capstone-`
2. Open `http://127.0.0.1:5500/index.html` with VS Code Live Server

## What I Learned
The hardest edge case was handling semester date boundaries and offline network states without breaking the core daily calculation—clamping remaining days with `Math.max(1, rawDiffDays)` eliminated division-by-zero bugs. Building every dynamic DOM element with `document.createElement` and `textContent` instead of `innerHTML` kept user notes completely XSS-safe. If I were starting over, I would add custom per-category cap sliders earlier, and I am proudest of how cleanly the offline fallback keeps KES logging 100% functional when the exchange-rate API is unreachable.

## License
MIT