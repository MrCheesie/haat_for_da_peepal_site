# Haat of the Peepal

The site for **Haat of the Peepal**, a student-run fair at MGIS. Visitors pick a table on an
interactive map of the fairgrounds, see the price for every area, and reserve a spot.

Built with Astro + Preact, hosted on Vercel. Stalls live in **PocketBase**; the older NocoDB client
is still in the repo and can be switched back on with one environment variable (see below).

## Run it

```bash
npm install
npm run dev      # http://localhost:4321
npm run build    # production build
npm run check    # typecheck
```

With no environment variables set the site runs on **demo data**: the map is fully interactive and
bookings are kept in memory, so you can build and test before a database exists. The map shows a small
"Demo data" note in that mode.

## Environment variables

Copy `.env.example` to `.env` and fill in:

| Variable                 | Purpose                                                          |
| ------------------------ | ---------------------------------------------------------------- |
| `DATA_BACKEND`           | `pocketbase` (default) or `nocodb` — which store to read/write    |
| `POCKETBASE_URL`         | **Required** for PocketBase. Instance root, e.g. `https://pb.example.com` |
| `POCKETBASE_API_KEY`     | **Required** for PocketBase. Superuser token → Settings → Tokens  |
| `POCKETBASE_COLLECTION`  | Collection holding the stalls. Default `haat_data`                |
| `NOCODB_URL`             | Only for `DATA_BACKEND=nocodb`: URL you're on in NocoDB, e.g. `https://app.nocodb.com/api/v3/data/<baseId>/<tableId>/records`. A v2 table URL or a bare instance URL also work. |
| `NOCODB_API_TOKEN`       | Only for `DATA_BACKEND=nocodb`. NocoDB → Account Settings → Tokens |
| `NOCODB_TABLE_ID`        | Only needed if the URL above doesn't already contain the table id |
| `PUBLIC_CONTACT_NUMBERS` | Optional. Phone numbers for the payment notice, comma separated   |

These are **server-only** except `PUBLIC_CONTACT_NUMBERS`, and are read at request time by the API
routes. On Vercel, add the same values under *Project → Settings → Environment Variables* and
redeploy. Nothing secret is shipped to the browser: the API returns only table id, area, size,
state and selling description — never owner contact details.

### Switching back to NocoDB

The site talks to the database through `src/lib/store.ts`, which picks `src/lib/pocketbase.ts` or
`src/lib/nocodb.ts` based on `DATA_BACKEND`. The NocoDB client is untouched and still works —
set `DATA_BACKEND=nocodb` with the NocoDB variables filled in and everything reverts. Nothing else
needs to change.

### Moving the data across

`scripts/upload_to_pocketbase.py` (needs `pip install requests`) copies `nocodb_export.json` into
PocketBase, upserting on `table_id`, so it is safe to re-run:

```bash
python3 scripts/upload_to_pocketbase.py --dry-run   # report only
python3 scripts/upload_to_pocketbase.py             # create/update rows
```

## Editing records without a superuser

`/manage` is a small standalone editor (dark UI, no site chrome) so a couple of trusted people can
fix rows during the fair without superuser access. It logs in against the PocketBase `users`
collection and talks to PocketBase straight from the browser.

Access is controlled entirely by collection rules:

| Collection  | Rule                                        | Why |
| ----------- | ------------------------------------------- | --- |
| `users`     | `createRule = null`                         | No public sign-up. Accounts are created by a superuser in `/_/` → users.
| `haat_data` | list/view/create/update/delete = `@request.auth.id != ""` | Any signed-in editor can read and fix stalls. Superusers bypass rules, so the site's own API keeps working.

To add an editor: open `/_/`, go to **users**, create a record with an email + password, and send
them `/manage`. They sign in, fix the row, and the map picks it up on next load (the site reads
`/api/stalls` with `no-store`).

Delete the account afterwards if you like — the page is useless without one.

## Stall table

One row per bookable table, with these columns (same shape on PocketBase and NocoDB):

| Column                  | Type                                                                 |
| ----------------------- | -------------------------------------------------------------------- |
| `table_id`              | int, unique — must match the map's table ids (see below)              |
| `location`              | area code: `P1`, `P2`, `P3`, `I0`, `I1`, `I2`, `G2` (AV sells no tables) |
| `size`                  | `small` / `medium` / `large` (or `0` / `1` / `2`)                    |
| `price`                 | int in ₹ — left empty until payment is received                      |
| `state`                 | `available` / `reserved` / `bought`                                  |
| `owner_name`            | filled in by the site when someone books                              |
| `owner_email`           | filled in by the site when someone books                              |
| `owner_contact_no`      | filled in by the site when someone books                              |
| `owner_selling_what`    | filled in by the site when someone books                              |
| `has_owner_been_emailed`| boolean, for the confirmation emailer script (not used by the site)   |

You do **not** need to pre-create every row: if a table has no row yet, the site creates one on
booking. Add rows when you want to set a state (mark a table reserved or sold out by hand) or a
paid `price`.

To mark a table as paid, set `state` to `bought` and fill in `price`. Both are shown on the map
immediately; the site re-reads the table on every page load.

### Table ids

Ids are stable and derived from the map, grouped by area:

| Area | `table_id` |
| ---- | ---------- |
| P3   | 1–13       |
| P2   | 101–113    |
| P1   | 201–213    |
| I2   | 301–310    |
| I1   | 401–408    |
| I0   | 501–504    |
| AV   | — (film screening, no stalls) |
| G2   | 701–704    |

## Pricing

Every table's price is `base price for its size × the area's multiplier`, rounded to ₹25.

- Base prices live in `src/lib/pricing.ts` (`BASE_PRICES`).
- Multipliers live next to each area in `src/lib/map.ts` (`multiplier`), with P3 as the reference
  area at 1.0. The busier the corner of the fair, the higher the multiplier.
- Change those two places and every price on the site, the size picker and the map labels update.

## The map

`src/lib/map.ts` is the single source of truth for the layout: zone polygons, table grids, area
labels, gates, café, stage and parking, all in a 1200 × 860 SVG viewBox. It was redrawn from
`pricing_plan.png` — every zone, gate and landmark of the hand-drawn plan, rebuilt as clean vectors
with typed labels.

To add tables to an area, add or change a grid:

```ts
{ x: 90, y: 385, cols: 5, rows: 2, w: 34, h: 34, gap: 7, size: 'small' }
```

Table ids are regenerated from grid order, so adding a grid at the end of an area is safe; inserting
one in the middle shifts the ids of the tables after it.

## Pages

| Route       | What it is                                             |
| ----------- | ------------------------------------------------------ |
| `/`         | Hero + the map and booking flow                        |
| `/about`    | Why the fair exists — the fundraiser and the group photo |
| `/help`     | FAQs and contacts                                      |
| `/why-haat` | What a haat is, and the peepal                         |
| `/credits`  | Made by Alris Dhanwani, idea by Vraj Shah              |

`/why-haat` is linked from the word "Haat" in the site title.

The group photo on `/about` is picked up automatically: add
`public/images/group-photo.jpg` and it replaces the placeholder on the next build — no code change
needed.

## Deploying to Vercel

The project includes the `@astrojs/vercel` adapter. Push to a repo, import it in Vercel, add the
environment variables above, and deploy — no other configuration needed. The pages are prerendered
and served statically; `/api/stalls` and `/api/reserve` run as serverless functions.
