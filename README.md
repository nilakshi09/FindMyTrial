<div align="center">

# 🔬 FindMyTrial

**Clinical trial search in plain English.**

Describe your condition in your own words and find clinical trials that are recruiting right now.

[![Live Demo](https://img.shields.io/badge/demo-live-C8922A?style=for-the-badge&logo=vercel&logoColor=white)](https://find-my-trial-teal.vercel.app)
[![Next.js](https://img.shields.io/badge/Next.js-13-black?style=for-the-badge&logo=next.js)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![License](https://img.shields.io/badge/license-MIT-green?style=for-the-badge)](./LICENSE)

[Live Demo](https://find-my-trial-teal.vercel.app) · [Features](#features) · [Getting Started](#getting-started) · [API](#api-reference)

</div>

---

## About

[ClinicalTrials.gov](https://clinicaltrials.gov) lists hundreds of thousands of studies, but it is built for researchers. Patients have to know the medical terms, understand trial phases, and read through dense eligibility criteria.

FindMyTrial lets them type something like:

> *"I have stage 2 lupus and my current treatment stopped working"*

It turns that sentence into a ClinicalTrials.gov query, keeps only trials that are recruiting, and shows the results as short, readable cards.

## Features

- **Plain-English search**: everyday phrases are mapped to clinical terms, such as "stopped working" to *refractory* and "came back" to *recurrent*
- **Live data**: results come from the ClinicalTrials.gov API v2, recruiting trials only
- **Readable results**: phase, duration, age range, location, and possible compensation at a glance
- **Filters**: narrow results by phase, study type, and age
- **Saved trials**: stored in the browser for guests and in the database for signed-in users
- **Share with a doctor**: copy a link that lasts 30 days, download a PDF, or open a prefilled Gmail draft
- **Trial alerts**: daily or weekly emails when new trials match a search
- **Accounts**: email and password or Google sign-in; searching needs no account

## How It Works

```mermaid
flowchart LR
    A[Plain-English query] --> B[Parse condition,<br/>stage and location]
    B --> C{Cached?}
    C -- Yes --> F[Trial cards]
    C -- No --> D[ClinicalTrials.gov API]
    D --> E[Simplify and cache<br/>for 5 minutes]
    E --> F
```

Parsing is rule-based and lives in [`shared/utils/trial-helpers.ts`](./shared/utils/trial-helpers.ts).

## Tech Stack

| Layer | Technology |
|-------|------------|
| Framework | Next.js 13 (App Router), React 18, TypeScript |
| UI | Tailwind CSS, shadcn/ui, Radix UI, Framer Motion |
| Database | PostgreSQL (Supabase) with Prisma |
| Authentication | NextAuth.js |
| Cache | Upstash Redis |
| Email | Resend |
| Monitoring | Sentry, Plausible |
| Hosting | Vercel |

## Project Structure

```
FindMyTrial/
├── frontend/          # Next.js app: the website and its API routes
│   ├── app/           # Pages and /api routes
│   ├── components/    # React components
│   ├── hooks/         # Saved trials, search history, and more
│   ├── lib/           # Prisma, Redis, PDF, and sharing helpers
│   └── prisma/        # Database schema and migrations
├── shared/            # Query parsing and formatting used by both apps
├── backend/           # Optional standalone Express search API
└── docs/              # Idea, requirements, and technical specification
```

The website does not need `backend/`. It uses its own API routes in `frontend/app/api`.

## Getting Started

### Prerequisites

- Node.js 20 or later
- A PostgreSQL database, for example [Supabase](https://supabase.com)
- An [Upstash Redis](https://upstash.com) database
- A [Resend](https://resend.com) API key

### 1. Clone and install

```bash
git clone https://github.com/nilakshi09/FindMyTrial.git
cd FindMyTrial/frontend
npm install
```

### 2. Add environment variables

Create `frontend/.env`. Never commit this file.

```env
# Database
DATABASE_URL=
DIRECT_URL=

# Authentication
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=

# Cache
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=

# Email
RESEND_API_KEY=

# Optional
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
CRON_SECRET=
NEXT_PUBLIC_BASE_URL=http://localhost:3000
NEXT_PUBLIC_SENTRY_DSN=
```

| Variable | Purpose |
|----------|---------|
| `DATABASE_URL` | PostgreSQL connection used by the app (the pooled URL on Supabase) |
| `DIRECT_URL` | Direct PostgreSQL connection used for migrations |
| `NEXTAUTH_SECRET` | Any long random string |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Needed for Google sign-in |
| `CRON_SECRET` | Needed to run trial alerts |
| `NEXT_PUBLIC_BASE_URL` | Site address used in alert emails |

For Google sign-in, add `http://localhost:3000/api/auth/callback/google` as an authorized redirect URI in Google Cloud Console.

### 3. Set up the database and run

```bash
npx prisma migrate deploy
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Optional: run the Express API

```bash
cd backend
npm install
npm run dev
```

It runs at `http://localhost:3001`.

## Scripts

Run these from `frontend/`.

| Command | What it does |
|---------|--------------|
| `npm run dev` | Start the development server |
| `npm run build` | Create a production build |
| `npm run start` | Serve the production build |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Check types |

## API Reference

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/search?q=&location=&pageToken=` | Search recruiting trials (`q` needs at least 3 characters) |
| `GET` | `/api/trial/:nctId` | Get one trial |
| `POST` | `/api/share` | Create a share link for up to 10 trials |
| `GET` | `/api/share?id=` | Read a shared summary |
| `GET` `POST` `DELETE` | `/api/user/saved` | Manage saved trials (sign-in required) |
| `GET` `POST` | `/api/alerts` | List or create alerts |
| `PATCH` `DELETE` | `/api/alerts/:id` | Change or remove an alert |
| `POST` | `/api/cron/process-alerts` | Send due alerts (requires the `x-cron-secret` header) |

```bash
curl "http://localhost:3000/api/search?q=stage+2+lupus"
```

## Deployment

The live site runs on Vercel.

1. Import the repository and set **Root Directory** to `frontend`.
2. Add the environment variables above, with `NEXTAUTH_URL` and `NEXT_PUBLIC_BASE_URL` set to your site's address.
3. Set the function region in [`frontend/vercel.json`](./frontend/vercel.json) close to your database. It is currently `sin1` (Singapore).
4. Run `npx prisma migrate deploy` against the production database when the schema changes.
5. To send alerts, have a scheduler call `POST /api/cron/process-alerts` once a day with the `x-cron-secret` header. Weekly alerts go out on Mondays (UTC).

## Known Limitations

- Password reset is not available yet.
- Trial summaries are shortened from the original text, not rewritten, so some medical terms remain.
- No scheduler is included for trial alerts.

## Contributing

Issues and pull requests are welcome. Before opening a pull request, run `npm run build` in `frontend/`.

## Disclaimer

FindMyTrial is not a medical provider and does not give medical advice. Always talk to your doctor before joining a clinical trial. Trial data comes from [ClinicalTrials.gov](https://clinicaltrials.gov) and is provided as is.

## License

Released under the [MIT License](./LICENSE).

---

<div align="center">

Built by [Nilakshi Rahangdale](https://github.com/nilakshi09)

</div>
