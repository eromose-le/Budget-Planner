# Budget Desk

Personal expense tracking with a calm monthly workflow.

Budget Desk is a focused finance dashboard for planning monthly income, assigning category budgets, and tracking every expense as paid or pending. It is designed for quick daily updates, clear category balances, and a ledger that stays readable on desktop and mobile.

![Budget Desk desktop overview](output/playwright/overview-desktop.png)

## Highlights

- Monthly overview with income, paid spending, pending expenses, and cash balance.
- Category budget planning with remaining balances and visual progress bars.
- Expense ledger with search, status filters, category filters, paid toggles, edit actions, and delete confirmation.
- Month creation and previous-budget copy flow for fast recurring planning.
- Local import, export, and reset tools for moving or restoring data.
- Responsive interface built for both dense desktop review and quick mobile entry.
- Seeded Nigerian Naira (`NGN`) data model that can be adapted to another currency.

## Screens

| Desktop overview | Mobile ledger |
| --- | --- |
| ![Desktop monthly overview](output/playwright/overview-desktop.png) | ![Mobile expense ledger](output/playwright/ledger-mobile.png) |

## Tech Stack

- [Next.js](https://nextjs.org/) app router and React client components.
- [Vinext](https://github.com/cloudflare/vinext) for the Cloudflare-oriented build pipeline.
- TypeScript for application logic and data shapes.
- Tailwind CSS entrypoint with custom CSS design tokens.
- Lucide React for interface icons.
- Browser `localStorage` for client-side persistence.

## Getting Started

### Prerequisites

- Node.js `>=22.13.0`
- npm

### Install

```bash
npm install
```

### Run Locally

```bash
npm run dev
```

Then open the local URL printed by Vinext.

### Build

```bash
npm run build
```

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vinext development server. |
| `npm run build` | Create a production build. |
| `npm run start` | Start the production server after building. |
| `npm run lint` | Run ESLint across the project. |
| `npm test` | Build and run the rendered HTML test suite. |
| `npm run db:generate` | Generate Drizzle migrations when database schema changes are added. |

## Project Structure

```text
app/
  page.tsx          Main Budget Desk application
  globals.css       Application styling and responsive layout
  layout.tsx        Metadata, fonts, and root layout
public/
  expenses.json     Seed categories, budgets, expenses, and currency
output/playwright/  Captured UI screenshots used in this README
tests/
  rendered-html.test.mjs
db/
  schema.ts         Reserved for future database-backed persistence
```

## Data Model

Budget Desk currently stores data in `localStorage` under the key `budget-desk-data-v2`. The initial shape is loaded from `public/expenses.json`:

```ts
type AppData = {
  version: number;
  currency: string;
  categories: Category[];
  budgets: Record<string, MonthBudget>;
  expenses: Expense[];
};
```

Each expense belongs to a month and category, has a paid status, and contributes to the month totals used across the overview and ledger.

## Quality Notes

`npm run build` is the primary verification command for the current app and should pass before shipping changes.

The existing `npm test` script still references starter-preview expectations from the original template. Refresh `tests/rendered-html.test.mjs` before treating it as the application-level regression suite.

## Deployment

The project is prepared for a Cloudflare-style Vinext deployment. `.openai/hosting.json` currently does not declare D1 or R2 bindings, so the app runs as a client-persisted personal tracker by default.

## Roadmap Ideas

- Persist budgets and expenses with D1 instead of local storage.
- Add CSV import/export mapping for bank statements.
- Support multiple currencies and locale-specific formatting.
- Add recurring expenses and scheduled monthly rollovers.
- Replace the starter-render test with coverage for the Budget Desk shell.
