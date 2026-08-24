# METCO Petroleum — Receipt Log

Photograph a receipt, the app reads it, you check the five values, it appends a row to your Google Sheet.

No accounts and no login screen — one shared access code guards the API so it can't be used by anyone who stumbles across the URL.

**Columns written to the sheet:** `Invoice Date` · `Invoice Number` · `Supplier Name` · `Description` · `Amount`

---

## How it works

1. **In the browser.** The photo is resized to 1800px and re-encoded as JPEG before it leaves the device — a 12 MP phone photo becomes ~300 KB. A focus score is computed at the same time; a visibly blurred shot is rejected there and then, so no API call is spent on it.
2. **`/api/extract`.** The image goes to Claude, which transcribes every line, judges whether the values can be trusted, and fills the five columns with a per-field confidence.
3. **You check it.** Anything the model was unsure of is flagged amber. You can edit any field. The full OCR transcript is one click away.
4. **`/api/append`.** The row is written to the sheet.

If the model decides the image is too poor to read reliably — blur, glare, a cut edge, faded thermal print — it says so and the save form is replaced by "photograph it again". You can still override and type the row by hand.

---

## Setup

### 1. Anthropic API key

[console.anthropic.com](https://console.anthropic.com) → API keys → create one. Roughly **2–4 US cents per receipt** at the default settings.

### 2. Google service account

Google will not let anything write to a sheet anonymously, so the server needs its own identity. A service account is a robot Google account that can see nothing until you share a specific sheet with it.

1. [console.cloud.google.com](https://console.cloud.google.com) → create a project (any name).
2. **APIs & Services → Library** → search "Google Sheets API" → **Enable**.
3. **APIs & Services → Credentials → Create credentials → Service account.** Name it `metco-receipts`, skip the optional role and access steps, click Done.
4. Click the new service account → **Keys → Add key → Create new key → JSON**. A file downloads. It contains `client_email` and `private_key` — you need both.
5. Open your Google Sheet → **Share** → paste the `client_email` value → give it **Editor** → Send.

> Treat that JSON file like a password. Don't commit it, don't email it. Once the two values are in Vercel you can delete the file.

### 3. The sheet

Create a sheet, or use an existing one. **You don't need to type the headings** — if row 1 is blank the app writes them on first unlock. If row 1 already has different headings, the app tells you rather than overwriting them.

The sheet id is the long string in its URL:
`https://docs.google.com/spreadsheets/d/`**`1a2b3c...`**`/edit`

### 4. Environment variables

Copy `.env.example` to `.env.local` and fill it in, then `npm install && npm run dev`.

Generate a strong access code:

```bash
openssl rand -base64 24
```

### 5. Deploy to Vercel

```bash
git remote add origin git@github.com:YOU/metco-receipts.git
git push -u origin main
```

Then on [vercel.com](https://vercel.com): **Add New → Project → import the repo**. Before clicking Deploy, add every variable from `.env.example` under **Environment Variables**.

For `GOOGLE_PRIVATE_KEY`, paste the value straight from the JSON file including the `-----BEGIN PRIVATE KEY-----` and `-----END PRIVATE KEY-----` lines. Both real newlines and `\n` escapes work.

After the first deploy, optionally set `ALLOWED_ORIGINS` to your deployed URL and redeploy.

---

## Security

The app has no login, but the API is not open:

| Layer | What it does |
|---|---|
| **Access code** | Every API call must carry `x-metco-access`. Compared in constant time, so the code can't be guessed by timing. Held in `localStorage` and sent as a header — never in a URL, so it can't leak through browser history or a server log. |
| **Brute-force cap** | 30 attempts per IP per 5 minutes, applied *before* the code is checked. |
| **Rate limits** | 20 extractions, 40 appends, 60 unlocks per IP per minute. This is what stops a leaked code from draining the Anthropic budget. |
| **Size cap** | Uploads over 3 MB are rejected before any API call is made. |
| **Origin lock** | Optional `ALLOWED_ORIGINS` rejects calls from other websites. |
| **Formula guard** | A cell starting with `=`, `+`, `-` or `@` is written as text, so nothing pasted into a receipt can execute in the sheet. |
| **Field allowlist** | `/api/append` reads only the five known columns; anything else a client sends is discarded. |
| **No indexing** | `X-Robots-Tag: noindex` plus `nosniff`, `DENY` framing and a `no-referrer` policy on every response. |

Secrets live only in `src/lib/env.ts`, which is never imported by a client component, so none of them can end up in the browser bundle.

**One limitation, stated plainly:** rate limits are held in each serverless instance's memory, so under heavy traffic Vercel may run several instances and the effective ceiling multiplies. It bounds abuse; it is not a hard global quota. If you ever need one, put Upstash Redis behind `src/lib/ratelimit.ts` — that file is the only thing that changes.

If the access code leaks: change `APP_ACCESS_CODE` in Vercel and redeploy. Everyone re-enters the new one once.

---

## Changing the columns

Everything about the sheet schema lives in **`src/lib/columns.ts`**. Add, remove, rename or reorder an entry there — each one carries the exact heading plus the instruction the model follows when filling it. Redeploy, then line row 1 of the sheet up to match (or clear row 1 and let the app rewrite it).

The form, the JSON schema sent to Claude, the validation and the append order all derive from that one list. Nothing else needs editing.

---

## Costs

| | |
|---|---|
| Vercel | Free tier is plenty |
| Google Sheets API | Free |
| Anthropic | ~2–4¢ per receipt |

Set `ANTHROPIC_EFFORT=medium` to cut the per-receipt cost at some expense of care on difficult receipts. `ANTHROPIC_MODEL` can be pointed at a cheaper model, but accuracy on faded thermal receipts drops noticeably.

---

## Local development

```bash
npm install
npm run dev        # http://localhost:3000
npm run typecheck
npm run build
```
