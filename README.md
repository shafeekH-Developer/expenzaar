# Expenzaar

A mobile-first expense and budget tracker that answers one question every morning: **how much can I spend today?**

You enter what you earn, your fixed bills and a monthly saving target. Expenzaar works out a daily limit from the rest and keeps it up to date as you spend. It also tracks dues, savings goals and monthly statements, and it installs on your phone like an app.

**Live app:** https://expenzaar-ten.vercel.app
(The back end runs on free hosting and sleeps when idle, so the first request after a quiet spell can take up to a minute.)

<p align="center">
  <img src="docs/screenshots/home.png" width="230" alt="Home: how much you can spend today" />
  <img src="docs/screenshots/add-expense.png" width="230" alt="Add an expense" />
  <img src="docs/screenshots/goals.png" width="230" alt="Savings goals" />
</p>
<p align="center">
  <img src="docs/screenshots/charts.png" width="230" alt="Charts" />
  <img src="docs/screenshots/statement.png" width="230" alt="Monthly statement" />
</p>

## What it does

- **Daily limit.** Income, minus bills, minus your saving target, spread over the days left. Shown as one big number with a green, amber or red status.
- **Expenses.** Add one in a few taps, with category chips and a note. Money-in and money-out are shown with a short coins-and-notes animation.
- **Income.** Monthly salary or daily wages.
- **Bills and dues.** Fixed monthly bills are taken out of your allowance. One-off dues (a loan to a friend, a fee) show a badge when they are close or overdue, and paying one moves it into your history.
- **Savings and goals.** Deposit and withdraw, set a monthly target, and queue goals. Your savings fill them from the top, and each goal shows how many months are left.
- **Charts.** Last 30 days and last 12 months, spending by category, each with a table view for accessibility.
- **Statements.** A monthly statement of what came in, what went out and where it went. You can choose the day your period starts (for example the 13th to the 12th) to match your pay cycle, and get it by email when a period ends.
- **Accounts.** Sign-up with an email code, forgot-password by email code, and a short welcome screen asking how you are paid.
- **Installable.** A web app you can add to your home screen. The app opens offline, but your numbers need a connection.

## How it is built

```
React (Vite)  ──►  Express API  ──►  PostgreSQL (Neon)
   Vercel            Render             ▲
                       │                │
                       └──►  Flask analytics service (Render)
```

| Part | Tech | Job |
| --- | --- | --- |
| `web/` | React 19, Vite, plain CSS | The mobile-first interface, installable web app |
| `api/` | Node.js, Express 5, PostgreSQL | Accounts, saving data, validation, emails |
| `analytics/` | Python, Flask | Budget, trends, notifications and statement calculations |

The Express API handles login and data, then asks the Flask service to do the calculations. The browser never talks to Flask directly. The two services share a secret key in a request header.

### Decisions worth knowing about

- **Money is stored as whole paise (integers), never floats.** Amounts cross the API as rupee strings and are validated to two decimals.
- **The calculations live in a separate Python service as pure functions**, so they can be tested without a server or a database.
- **Statement periods can start on any day from 1 to 28.** The statement email is sent once per period, with a claim row in the database so a retry can never send it twice.
- **Daily emails run from a scheduled GitHub Actions workflow** (`.github/workflows/statements.yml`) that calls a key-protected API endpoint. There is no always-on worker.
- **The service worker never caches `/api` calls**, so private money data is not kept by it.

### Security

- Passwords hashed with bcrypt (cost 12); login does a dummy hash for unknown emails so timing does not reveal who has an account.
- Login uses a JWT in an HTTP-only cookie.
- Email codes are 6 digits, stored only as an HMAC hash, expire after 10 minutes, allow 5 attempts, and work once.
- Rate limits on every route, with stricter ones on sign-up, login and the code endpoints.
- SQL uses parameters throughout, and `helmet` sets security headers.
- Secrets live in environment variables. `.env` files are never committed.

## Run it locally

You need Node.js 20+, Python 3.12+, and a PostgreSQL database (a free [Neon](https://neon.tech) one works).

**1. Analytics service (Flask)**
```powershell
cd analytics
python -m venv venv
.\venv\Scripts\python.exe -m pip install -r requirements.txt
$env:ANALYTICS_KEY = "choose-a-long-random-value"
.\venv\Scripts\python.exe run.py
```
It listens on port 5001.

**2. API (Express)**
```powershell
cd api
npm.cmd install
Copy-Item .env.example .env
```
Fill in `api/.env`: `DATABASE_URL`, `JWT_SECRET`, and `ANALYTICS_KEY` (the same value as above). Make secrets with:
```powershell
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
```
Then create the tables and start the API:
```powershell
node scripts/initDb.js
node src/server.js
```
Leave `BREVO_API_KEY` empty while developing. Sign-up codes are printed in this terminal instead of being emailed.

**3. Web app (React)**
```powershell
cd web
npm.cmd install
npm.cmd run dev
```
Open http://localhost:5173. The dev server forwards `/api` to the API on port 4000.

## Tests

```powershell
cd api ; npm.cmd test                                    # 180+ tests: Jest, supertest, in-memory PostgreSQL
cd analytics ; .\venv\Scripts\python.exe -m pytest       # 110+ tests: pytest
```
The API tests run against an in-memory PostgreSQL (pg-mem) and never send real email.

## Deployment

| Part | Host | Notes |
| --- | --- | --- |
| Web | Vercel | Rewrites `/api/*` to the Render API, so the login cookie stays first-party |
| API | Render | Environment variables set in the dashboard |
| Analytics | Render | Private key shared with the API |
| Database | Neon | PostgreSQL |
| Daily statement job | GitHub Actions | Needs the `API_URL` and `CRON_SECRET` repository secrets |

## What I would add next

- Recurring expenses (rent, subscriptions) that add themselves.
- Export to CSV.
- Push notifications for dues.
- Multiple currencies.

## About

Built by **Shafeek** as a full-stack portfolio project to practise React, Node/Express, Flask and PostgreSQL working together.