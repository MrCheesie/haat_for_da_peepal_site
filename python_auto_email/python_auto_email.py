#!/usr/bin/env python3
"""
Automated email script for Haat of the Peepal.
Fetches stall records from PocketBase (or NocoDB, see DATA_BACKEND) and sends
emails based on state:
- If has_owner_been_emailed is false and state is 'reserved': sends "space reserved" email
- If state is 'bought' (paid) and has_owner_been_emailed is 'reserved': sends "payment confirmed" email

Which store it reads is the same switch the website uses:
    DATA_BACKEND=pocketbase   (default when POCKETBASE_URL + POCKETBASE_API_KEY are set)
    DATA_BACKEND=nocodb       (legacy — the old client is still here unchanged)
"""

import argparse
import os
import sys
import smtplib
import requests
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from typing import List, Dict, Any, Optional
from dotenv import load_dotenv

load_dotenv()

NOCODB_URL = os.getenv("NOCODB_URL")
NOCODB_API_TOKEN = os.getenv("NOCODB_API_TOKEN")
POCKETBASE_URL = (os.getenv("POCKETBASE_URL") or "").strip().rstrip("/")
POCKETBASE_API_KEY = os.getenv("POCKETBASE_API_KEY")
POCKETBASE_COLLECTION = (os.getenv("POCKETBASE_COLLECTION") or "haat_data").strip()
EMAIL_SENDER = os.getenv("EMAIL_SENDER")
EMAIL_APP_PASSWORD = os.getenv("EMAIL_APP_PASSWORD")
CC_EMAILS = [EMAIL_SENDER, "siddhanth.c@mgis.in"]

DRY_RUN = False


def choose_backend() -> str:
    """Same rule as src/lib/store.ts: explicit wins, else PocketBase if ready."""
    explicit = (os.getenv("DATA_BACKEND") or "").strip().lower()
    if explicit in ("pocketbase", "nocodb"):
        return explicit
    if POCKETBASE_URL and POCKETBASE_API_KEY:
        return "pocketbase"
    return "nocodb"


BACKEND = choose_backend()

if BACKEND == "pocketbase":
    if not all([POCKETBASE_URL, POCKETBASE_API_KEY, EMAIL_SENDER, EMAIL_APP_PASSWORD]):
        print("Missing required environment variables (POCKETBASE_URL, POCKETBASE_API_KEY, EMAIL_SENDER, EMAIL_APP_PASSWORD)")
        sys.exit(1)
else:
    if not all([NOCODB_URL, NOCODB_API_TOKEN, EMAIL_SENDER, EMAIL_APP_PASSWORD]):
        print("Missing required environment variables (NOCODB_URL, NOCODB_API_TOKEN, EMAIL_SENDER, EMAIL_APP_PASSWORD)")
        sys.exit(1)

HEADERS = {
    "xc-token": NOCODB_API_TOKEN,
    "Content-Type": "application/json",
}

POCKETBASE_HEADERS = {
    "Authorization": POCKETBASE_API_KEY or "",
    "Content-Type": "application/json",
}


THEME_COLORS = {
    "olive": "#5e5c2d",
    "olive_soft": "#999a57",
    "marigold": "#fed16d",
    "blush": "#efb8a9",
    "denim": "#7a8ea1",
    "mauve": "#a16a84",
    "berry": "#72243a",
    "paper": "#fbf7ec",
    "card": "#fffdf6",
    "line": "#e4ddc6",
    "ink": "#3d3b20",
    "ink_soft": "#6c6a4c",
}

CONTACT_NUMBERS = os.getenv("CONTACT_NUMBERS", "+91 7041062902,+91 8758533647").split(",")


def fetch_all_records_nocodb() -> list[dict[str, Any]]:
    """Fetch all stall records from NocoDB."""
    records = []
    limit = 100
    offset = 0

    while True:
        params = {"limit": limit, "offset": offset}
        response = requests.get(NOCODB_URL, headers=HEADERS, params=params)
        response.raise_for_status()
        data = response.json()

        if "list" in data:
            page_records = data["list"]
        elif "records" in data:
            # v3 API: records have id at top level, fields nested
            page_records = []
            for r in data["records"]:
                fields = r.get("fields", {})
                # Include the record ID
                if "id" in r:
                    fields["_nocodb_id"] = r["id"]
                elif "Id" in r:
                    fields["_nocodb_id"] = r["Id"]
                page_records.append(fields)
        else:
            page_records = []

        if not page_records:
            break

        records.extend(page_records)
        if len(page_records) < limit:
            break
        offset += limit

    return records


_pocketbase_collection_id: Optional[str] = None


def pocketbase_collection_id() -> str:
    """Resolve the collection name to its id (PocketBase's records API wants the id)."""
    global _pocketbase_collection_id
    if _pocketbase_collection_id:
        return _pocketbase_collection_id
    if POCKETBASE_COLLECTION.startswith("pbc_"):
        _pocketbase_collection_id = POCKETBASE_COLLECTION
        return _pocketbase_collection_id
    response = requests.get(
        f"{POCKETBASE_URL}/api/collections/{POCKETBASE_COLLECTION}",
        headers=POCKETBASE_HEADERS,
        timeout=30,
    )
    response.raise_for_status()
    _pocketbase_collection_id = response.json()["id"]
    return _pocketbase_collection_id


def fetch_all_records_pocketbase() -> list[dict[str, Any]]:
    """Fetch all stall records from PocketBase."""
    collection_id = pocketbase_collection_id()
    records: list[dict[str, Any]] = []
    page = 1

    while True:
        response = requests.get(
            f"{POCKETBASE_URL}/api/collections/{collection_id}/records",
            headers=POCKETBASE_HEADERS,
            params={"perPage": 200, "page": page},
            timeout=60,
        )
        response.raise_for_status()
        data = response.json()
        items = data.get("items", [])
        for item in items:
            # PocketBase keeps its primary key at `id`, same role as NocoDB's.
            item["_record_id"] = item.get("id")
            records.append(item)
        if page >= data.get("totalPages", 1) or not items:
            break
        page += 1

    return records


def fetch_all_records() -> list[dict[str, Any]]:
    """Fetch all stall records from whichever store DATA_BACKEND selects."""
    if BACKEND == "pocketbase":
        return fetch_all_records_pocketbase()
    return fetch_all_records_nocodb()


def update_record_nocodb(record_id: str, updates: Dict[str, Any]) -> bool:
    """Update a record in NocoDB (v3 API format)."""
    # For v3 API, PATCH goes to base URL with id in body
    base_url = NOCODB_URL.split("/records")[0] + "/records"
    payload = {"id": record_id, "fields": updates}
    response = requests.patch(base_url, headers=HEADERS, json=payload)
    if response.ok:
        print(f"Updated record {record_id}: {updates}")
        return True
    else:
        print(f"Failed to update record {record_id}: {response.text}")
        return False


def update_record_pocketbase(record_id: str, updates: Dict[str, Any]) -> bool:
    """Update a record in PocketBase by its id."""
    collection_id = pocketbase_collection_id()
    response = requests.patch(
        f"{POCKETBASE_URL}/api/collections/{collection_id}/records/{record_id}",
        headers=POCKETBASE_HEADERS,
        json=updates,
        timeout=60,
    )
    if response.ok:
        print(f"Updated record {record_id}: {updates}")
        return True
    print(f"Failed to update record {record_id}: {response.text}")
    return False


def update_record(record_id: str, updates: Dict[str, Any]) -> bool:
    """Update a record in whichever store DATA_BACKEND selects."""
    if BACKEND == "pocketbase":
        return update_record_pocketbase(record_id, updates)
    return update_record_nocodb(record_id, updates)



def send_email(to_email: str, subject: str, html_body: str, cc_emails: list[str] = None) -> bool:
    """Send an email via SMTP with optional CC."""
    if DRY_RUN:
        print(f"[dry-run] would send to {to_email}: {subject}")
        return True
    try:
        msg = MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"] = EMAIL_SENDER
        msg["To"] = to_email
        if cc_emails:
            msg["Cc"] = ", ".join(cc_emails)

        msg.attach(MIMEText(html_body, "html"))

        # Combine To + CC for actual delivery
        recipients = [to_email]
        if cc_emails:
            recipients.extend(cc_emails)

        with smtplib.SMTP_SSL("smtp.gmail.com", 465) as server:
            server.login(EMAIL_SENDER, EMAIL_APP_PASSWORD)
            server.send_message(msg, to_addrs=recipients)

        print(f"Email sent to {to_email}: {subject}" + (f" (CC: {', '.join(cc_emails)})" if cc_emails else ""))
        return True
    except Exception as e:
        print(f"Failed to send email to {to_email}: {e}")
        return False


def get_email_template(title: str, content: str, contact_info: str = "") -> str:
    """Generate HTML email template with theme colors."""
    return f"""
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin: 0; padding: 0; font-family: ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: {THEME_COLORS['paper']}; color: {THEME_COLORS['ink']};">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
        <tr>
            <td style="background-color: {THEME_COLORS['card']}; border: 1px solid {THEME_COLORS['line']}; border-radius: 18px; padding: 40px;">
                <!-- Header -->
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                    <tr>
                        <td style="text-align: center; padding-bottom: 24px; border-bottom: 1px solid {THEME_COLORS['line']};">
                            <div style="display: inline-flex; align-items: center; gap: 12px; margin-bottom: 16px;">
                                <div style="width: 40px; height: 40px; border-radius: 50% 50% 50% 4px; background: {THEME_COLORS['olive_soft']}; position: relative;">
                                    <div style="position: absolute; inset: 10px; border-radius: 50%; background: {THEME_COLORS['paper']};"></div>
                                </div>
                                <span style="font-family: 'Iowan Old Style', 'Palatino Linotype', Palatino, 'Times New Roman', serif; font-size: 24px; font-weight: 600; color: {THEME_COLORS['olive']};">Haat of the Peepal</span>
                            </div>
                        </td>
                    </tr>
                </table>

                <!-- Title -->
                <h1 style="font-family: 'Iowan Old Style', 'Palatino Linotype', Palatino, 'Times New Roman', serif; font-size: 28px; font-weight: 600; color: {THEME_COLORS['olive']}; margin: 24px 0 16px; text-align: center; line-height: 1.3;">{title}</h1>

                <!-- Content -->
                <div style="font-size: 16px; line-height: 1.7; color: {THEME_COLORS['ink']};">
                    {content}
                </div>

                <!-- Contact Info -->
                {f'''
                <div style="margin-top: 32px; padding: 20px; background-color: #f7f2e0; border-left: 4px solid {THEME_COLORS['marigold']}; border-radius: 12px;">
                    <p style="margin: 0 0 12px; font-weight: 600; color: {THEME_COLORS['olive']};">For payment queries, contact:</p>
                    <ul style="margin: 0; padding-left: 20px; color: {THEME_COLORS['ink_soft']};">
                        {''.join(f'<li>{num.strip()}</li>' for num in CONTACT_NUMBERS)}
                    </ul>
                </div>
                ''' if contact_info else ''}

                <!-- Footer -->
                <div style="margin-top: 32px; padding-top: 20px; border-top: 1px solid {THEME_COLORS['line']}; text-align: center; color: {THEME_COLORS['ink_soft']}; font-size: 14px;">
                    <p style="margin: 0;">This is an automated message from Haat of the Peepal.</p>
                    <p style="margin: 8px 0 0;">MGIS Community Fair</p>
                </div>
            </td>
        </tr>
    </table>
</body>
</html>
"""


def build_reserved_email(owner_name: str, table_id: int, location: str, size: str, selling: str, price: Optional[int]) -> tuple[str, str]:
    """Build the 'space reserved' email."""
    subject = "Your space at Haat of the Peepal is reserved!"

    price_text = f"₹{price:,}" if price else "To be confirmed"
    size_label = {"small": "Small", "medium": "Medium", "large": "Large"}.get(size.lower(), size.capitalize())

    content = f"""
    <p>Dear {owner_name},</p>

    <p>Great news! Your stall space has been <strong style="color: {THEME_COLORS['olive']};">reserved</strong> for the Haat of the Peepal.</p>

    <table role="presentation" cellpadding="0" cellspacing="0" style="width: 100%; margin: 24px 0; border-collapse: collapse;">
        <tr>
            <td style="padding: 12px 0; border-bottom: 1px solid {THEME_COLORS['line']}; color: {THEME_COLORS['ink_soft']};">Location</td>
            <td style="padding: 12px 0; border-bottom: 1px solid {THEME_COLORS['line']}; text-align: right; font-weight: 600;">{location}</td>
        </tr>
        <tr>
            <td style="padding: 12px 0; border-bottom: 1px solid {THEME_COLORS['line']}; color: {THEME_COLORS['ink_soft']};">Size</td>
            <td style="padding: 12px 0; border-bottom: 1px solid {THEME_COLORS['line']}; text-align: right; font-weight: 600;">{size_label}</td>
        </tr>
        <tr>
            <td style="padding: 12px 0; border-bottom: 1px solid {THEME_COLORS['line']}; color: {THEME_COLORS['ink_soft']};">You're Selling</td>
            <td style="padding: 12px 0; border-bottom: 1px solid {THEME_COLORS['line']}; text-align: right; font-weight: 600;">{selling}</td>
        </tr>
        <tr>
            <td style="padding: 12px 0; color: {THEME_COLORS['ink_soft']};">Price</td>
            <td style="padding: 12px 0; text-align: right; font-weight: 600; color: {THEME_COLORS['berry']}; font-size: 18px;">{price_text}</td>
        </tr>
    </table>

    <p>Your spot is now held. To confirm your booking, please complete the payment. Once payment is received, you'll receive a confirmation email.</p>

    <p style="color: {THEME_COLORS['ink_soft']}; font-size: 14px;">If you have any questions, feel free to reach out to the organizers.</p>
    """

    return subject, get_email_template("Space Reserved ✨", content, contact_info=True)


def build_paid_email(owner_name: str, table_id: int, location: str, size: str, selling: str, price: Optional[int]) -> tuple[str, str]:
    """Build the 'payment confirmed' email."""
    subject = "Payment confirmed for your Haat of the Peepal stall"

    price_text = f"₹{price:,}" if price else "Paid"
    size_label = {"small": "Small", "medium": "Medium", "large": "Large"}.get(size.lower(), size.capitalize())

    content = f"""
    <p>Dear {owner_name},</p>

    <p>Excellent! Your payment has been <strong style="color: {THEME_COLORS['olive']};">confirmed</strong>. Your stall is now officially booked for the Haat of the Peepal.</p>

    <table role="presentation" cellpadding="0" cellspacing="0" style="width: 100%; margin: 24px 0; border-collapse: collapse;">
        <tr>
            <td style="padding: 12px 0; border-bottom: 1px solid {THEME_COLORS['line']}; color: {THEME_COLORS['ink_soft']};">Location</td>
            <td style="padding: 12px 0; border-bottom: 1px solid {THEME_COLORS['line']}; text-align: right; font-weight: 600;">{location}</td>
        </tr>
        <tr>
            <td style="padding: 12px 0; border-bottom: 1px solid {THEME_COLORS['line']}; color: {THEME_COLORS['ink_soft']};">Size</td>
            <td style="padding: 12px 0; border-bottom: 1px solid {THEME_COLORS['line']}; text-align: right; font-weight: 600;">{size_label}</td>
        </tr>
        <tr>
            <td style="padding: 12px 0; border-bottom: 1px solid {THEME_COLORS['line']}; color: {THEME_COLORS['ink_soft']};">You're Selling</td>
            <td style="padding: 12px 0; border-bottom: 1px solid {THEME_COLORS['line']}; text-align: right; font-weight: 600;">{selling}</td>
        </tr>
        <tr>
            <td style="padding: 12px 0; color: {THEME_COLORS['ink_soft']};">Amount Paid</td>
            <td style="padding: 12px 0; text-align: right; font-weight: 600; color: {THEME_COLORS['berry']}; font-size: 18px;">{price_text}</td>
        </tr>
    </table>

    <p>See you at the fair! We're excited to have you as part of the MGIS community celebration.</p>

    <p style="color: {THEME_COLORS['ink_soft']}; font-size: 14px;">If you have any questions, feel free to reach out to the organizers.</p>
    """

    return subject, get_email_template("Payment Confirmed ✅", content, contact_info=True)


def normalize_state(state: Any) -> str:
    """Normalize state value."""
    raw = str(state or "").strip().lower()
    if raw.startswith(("sold", "bought", "paid")):
        return "bought"
    if raw.startswith(("reserv", "hold")):
        return "reserved"
    return "available"


def normalize_email_status(status: Any) -> str:
    """Normalize has_owner_been_emailed value."""
    raw = str(status or "").strip().lower()
    if raw in ("true", "1", "yes", "reserved", "paid"):
        return raw
    return "false"


def process_records(records: list[dict[str, Any]]) -> None:
    """Process records and send appropriate emails."""
    for record in records:
        table_id = record.get("table_id") or record.get("Table ID")
        if not table_id:
            continue

        owner_email = record.get("owner_email") or record.get("Owner Email")
        owner_name = record.get("owner_name") or record.get("Owner Name") or "Stall Owner"
        location = record.get("location") or record.get("Location") or "TBD"
        # NocoDB stores size as 0=small, 1=medium, 2=large
        size_raw = record.get("size") or record.get("Size") or 0
        size = {0: "small", 1: "medium", 2: "large"}.get(int(size_raw), "small")
        selling = record.get("owner_selling_what") or record.get("Owner Selling What") or "Items"
        price = record.get("price") or record.get("Price")
        state = normalize_state(record.get("state") or record.get("State"))
        email_status = normalize_email_status(record.get("has_owner_been_emailed") or record.get("Has Owner Been Emailed"))
        # Use the store's internal record id (PocketBase `id`, or NocoDB's `_nocodb_id`)
        record_id = record.get("_record_id") or record.get("_nocodb_id")

        if not owner_email:
            continue

        print(f"Processing table #{table_id}: state={state}, email_status={email_status}")

        # Case 1: Reserved but not emailed yet
        if state == "reserved" and email_status == "false":
            subject, html = build_reserved_email(owner_name, table_id, location, size, selling, price)
            if send_email(owner_email, subject, html, CC_EMAILS):
                if record_id and not DRY_RUN:
                    update_record(str(record_id), {"has_owner_been_emailed": "reserved"})

        # Case 2: Paid/bought and email status is 'reserved' (sent reserved email but not paid email)
        elif state == "bought" and email_status == "reserved":
            subject, html = build_paid_email(owner_name, table_id, location, size, selling, price)
            if send_email(owner_email, subject, html, CC_EMAILS):
                if record_id and not DRY_RUN:
                    update_record(str(record_id), {"has_owner_been_emailed": "paid"})

        # Case 3: Paid/bought but never got reserved email (email_status is false)
        elif state == "bought" and email_status == "false":
            subject, html = build_paid_email(owner_name, table_id, location, size, selling, price)
            if send_email(owner_email, subject, html, CC_EMAILS):
                if record_id and not DRY_RUN:
                    update_record(str(record_id), {"has_owner_been_emailed": "paid"})


def main():
    global DRY_RUN

    parser = argparse.ArgumentParser(description="Send Haat of the Peepal booking emails.")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="report which emails would be sent, without sending or updating anything",
    )
    args = parser.parse_args()
    DRY_RUN = args.dry_run

    if DRY_RUN:
        print("[dry-run] no emails will be sent and no records will be changed")
    print(f"Fetching records from {'PocketBase' if BACKEND == 'pocketbase' else 'NocoDB'}...")
    records = fetch_all_records()
    print(f"Fetched {len(records)} records")

    process_records(records)
    print("Done!")


if __name__ == "__main__":
    main()
