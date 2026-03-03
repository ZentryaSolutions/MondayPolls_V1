# Monday Polls

A Monday.com app for creating and running interactive polls inside boards. Supports multiple-choice, rating, and ranking polls.

## Tech Stack

- Next.js
- Supabase (database)
- Monday SDK

## Setup

```bash
npm install
```

Add `.env.local` with your Supabase credentials:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

## Run

```bash
npm run dev    # Development
npm run build  # Production build
```

## Deploy to Monday

```bash
npx mapps code:push -i <APP_VERSION_ID>
```

## License

MIT
