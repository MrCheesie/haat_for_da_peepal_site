#!/usr/bin/env python3
"""
Upload `nocodb_export.json` into PocketBase.

The site reads its stalls from the PocketBase collection named by
`POCKETBASE_COLLECTION` (default `haat_data`). This script copies the exported
NocoDB rows into that collection, keyed on `table_id`, so re-running it is safe:

  * a table_id that already exists is PATCHed (state/owner/price refreshed)
  * a table_id that does not exist yet is created

Usage
-----
    python3 scripts/upload_to_pocketbase.py              # upload
    python3 scripts/upload_to_pocketbase.py --dry-run    # show what would change
    python3 scripts/upload_to_pocketbase.py --file other.json
    python3 scripts/upload_to_pocketbase.py --prune      # also delete PB rows
                                                         # whose table_id is not
                                                         # in the export

Credentials come from the repo `.env` (or the environment):
    POCKETBASE_URL=https://your-instance
    POCKETBASE_API_KEY=<superuser token>
    POCKETBASE_COLLECTION=haat_data   # optional
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from typing import Any

try:
    import requests
except ImportError:  # pragma: no cover - friendlier message than a traceback
    sys.exit("Missing dependency: pip install requests")

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_FILE = REPO_ROOT / "nocodb_export.json"
ENV_FILES = [REPO_ROOT / ".env", REPO_ROOT / "python_auto_email" / ".env"]

# Export field -> PocketBase field. The names match 1:1 today; keeping the map
# explicit means a schema rename only needs a change here.
FIELD_MAP = {
    "table_id": "table_id",
    "location": "location",
    "size": "size",
    "price": "price",
    "state": "state",
    "owner_name": "owner_name",
    "owner_email": "owner_email",
    "owner_contact_number": "owner_contact_number",
    "owner_selling_what": "owner_selling_what",
    "owner_selling_what_detailed": "owner_selling_what_detailed",
    "has_owner_been_emailed": "has_owner_been_emailed",
}

TEXT_FIELDS = {
    "location",
    "state",
    "owner_name",
    "owner_email",
    "owner_contact_number",
    "owner_selling_what",
    "owner_selling_what_detailed",
    "has_owner_been_emailed",
}


def load_env() -> None:
    """Fill os.environ from .env files without clobbering real env vars."""
    for path in ENV_FILES:
        if not path.exists():
            continue
        for raw in path.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            os.environ.setdefault(key, value)


def settings() -> tuple[str, str, str]:
    base = (os.getenv("POCKETBASE_URL") or "").strip().rstrip("/")
    token = (os.getenv("POCKETBASE_API_KEY") or "").strip()
    collection = (os.getenv("POCKETBASE_COLLECTION") or "haat_data").strip()
    missing = [
        name
        for name, value in (
            ("POCKETBASE_URL", base),
            ("POCKETBASE_API_KEY", token),
        )
        if not value
    ]
    if missing:
        sys.exit(f"Missing {', '.join(missing)} — add them to .env")
    # Tolerate a pasted .../api/ suffix.
    if base.endswith("/api"):
        base = base[: -len("/api")]
    return base, token, collection


def headers(token: str) -> dict[str, str]:
    return {"Authorization": token, "Content-Type": "application/json"}


def resolve_collection_id(base: str, token: str, collection: str) -> str:
    if collection.startswith("pbc_"):
        return collection
    response = requests.get(f"{base}/api/collections/{collection}", headers=headers(token), timeout=30)
    if response.status_code != 200:
        sys.exit(
            f"Could not read collection '{collection}' ({response.status_code}): "
            f"{response.text[:300]}\nCreate it in the PocketBase admin UI first."
        )
    return response.json()["id"]


def coerce(field: str, value: Any) -> Any:
    if value is None:
        return "" if field in TEXT_FIELDS else None
    if field in TEXT_FIELDS:
        return str(value)
    if field in {"table_id", "size", "price"}:
        try:
            return int(value)
        except (TypeError, ValueError):
            return None
    return value


def payload(row: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for source, target in FIELD_MAP.items():
        if source in row:
            out[target] = coerce(target, row[source])
    return out


def fetch_existing(base: str, token: str, collection_id: str) -> dict[int, dict[str, Any]]:
    """Map table_id -> existing PocketBase record."""
    existing: dict[int, dict[str, Any]] = {}
    page = 1
    while True:
        response = requests.get(
            f"{base}/api/collections/{collection_id}/records",
            headers=headers(token),
            params={"perPage": 200, "page": page},
            timeout=30,
        )
        if response.status_code != 200:
            sys.exit(f"Read failed ({response.status_code}): {response.text[:300]}")
        data = response.json()
        for record in data.get("items", []):
            table_id = record.get("table_id")
            if isinstance(table_id, int):
                existing[table_id] = record
        if page >= data.get("totalPages", 1):
            break
        page += 1
    return existing


def main() -> int:
    parser = argparse.ArgumentParser(description="Upload nocodb_export.json to PocketBase.")
    parser.add_argument("--file", type=Path, default=DEFAULT_FILE, help="export JSON to upload")
    parser.add_argument("--dry-run", action="store_true", help="report changes without writing")
    parser.add_argument(
        "--prune",
        action="store_true",
        help="delete PocketBase rows whose table_id is not in the export",
    )
    args = parser.parse_args()

    load_env()
    base, token, collection = settings()

    if not args.file.exists():
        sys.exit(f"Export file not found: {args.file}")
    rows = json.loads(args.file.read_text(encoding="utf-8"))
    if not isinstance(rows, list):
        sys.exit("Expected the export to be a JSON array of rows")

    collection_id = resolve_collection_id(base, token, collection)
    existing = fetch_existing(base, token, collection_id)
    print(f"PocketBase: {base}  collection: {collection} ({collection_id})")
    print(f"Export: {args.file}  rows: {len(rows)}  already in PocketBase: {len(existing)}")

    created = updated = unchanged = failed = 0
    seen: set[int] = set()

    for row in rows:
        table_id = row.get("table_id")
        if not isinstance(table_id, int):
            print(f"  skip row without integer table_id: {row!r}")
            continue
        seen.add(table_id)
        body = payload(row)
        current = existing.get(table_id)

        if current is None:
            created += 1
            action, method, url = "create", "post", f"{base}/api/collections/{collection_id}/records"
        else:
            changed = {
                key: value
                for key, value in body.items()
                if str(current.get(key)) != str(value)
            }
            if not changed:
                unchanged += 1
                continue
            updated += 1
            action = f"update ({', '.join(sorted(changed))})"
            method, url = "patch", f"{base}/api/collections/{collection_id}/records/{current['id']}"
            body = changed

        if args.dry_run:
            print(f"  [dry-run] {action} table_id={table_id}")
            continue

        response = getattr(requests, method)(url, headers=headers(token), json=body, timeout=30)
        if response.status_code not in (200, 201, 204):
            failed += 1
            print(f"  FAILED {action} table_id={table_id} ({response.status_code}): {response.text[:200]}")
        else:
            print(f"  ok {action} table_id={table_id}")

    pruned = 0
    if args.prune:
        for table_id, record in existing.items():
            if table_id in seen:
                continue
            pruned += 1
            if args.dry_run:
                print(f"  [dry-run] prune table_id={table_id}")
                continue
            response = requests.delete(
                f"{base}/api/collections/{collection_id}/records/{record['id']}",
                headers=headers(token),
                timeout=30,
            )
            if response.status_code != 204:
                print(f"  FAILED prune table_id={table_id}: {response.text[:200]}")
            else:
                print(f"  ok prune table_id={table_id}")

    print(
        f"\n{'Would create' if args.dry_run else 'Created'}: {created}  "
        f"{'would update' if args.dry_run else 'updated'}: {updated}  "
        f"unchanged: {unchanged}  "
        f"{'would prune' if args.dry_run else 'pruned'}: {pruned}  "
        f"failed: {failed}"
    )

    if not args.dry_run and not failed:
        final = fetch_existing(base, token, collection_id)
        print(f"PocketBase now holds {len(final)} rows")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
