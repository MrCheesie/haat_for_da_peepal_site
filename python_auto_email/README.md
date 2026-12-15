# python_auto_email

Sends booking emails for Haat of the Peepal by watching the stall table:
a **reserved** row with `has_owner_been_emailed = false` gets the "space
reserved" email, and a **paid** row whose flag is still `reserved` (or `false`)
gets the "payment confirmed" email. After an email goes out, the row's
`has_owner_been_emailed` is set to `reserved` / `paid` so it is never sent twice.

## Which database it reads

Same switch as the website (`src/lib/store.ts`):

| `DATA_BACKEND` | Reads / writes                                             |
| -------------- | ---------------------------------------------------------- |
| `pocketbase`   | `POCKETBASE_URL` + `POCKETBASE_API_KEY`, collection `POCKETBASE_COLLECTION` (default `haat_data`) |
| `nocodb`       | `NOCODB_URL` + `NOCODB_API_TOKEN` (legacy, still works)    |

If `DATA_BACKEND` is unset it uses PocketBase when its credentials are present,
otherwise NocoDB. Both code paths live in `python_auto_email.py` side by side.

## Running

```bash
.venv/bin/python python_auto_email.py --dry-run   # report only, no emails, no writes
.venv/bin/python python_auto_email.py             # send for real
```

`--dry-run` lists every table it would email and skips both the SMTP call and the
record update, so it is safe to run against live data.

`cron.py` runs the script every 5 minutes and writes `status.json`, which
`status_server.py` serves on port 8765 (funnelled by `start.sh`). It needs no
changes — it just executes `python_auto_email.py`.

## Required environment variables

Loaded from the repo `.env` (or the process environment):

```
DATA_BACKEND=pocketbase
POCKETBASE_URL=https://your-instance
POCKETBASE_API_KEY=<superuser token>
POCKETBASE_COLLECTION=haat_data

EMAIL_SENDER=<gmail address>
EMAIL_APP_PASSWORD=<gmail app password>
CONTACT_NUMBERS=+91 ...,+91 ...      # printed in the email footer
```
