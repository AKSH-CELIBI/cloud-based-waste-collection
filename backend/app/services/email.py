"""Gmail / SMTP email summary notifications for waste pickup requests."""

from __future__ import annotations

import asyncio
import html
import logging
import smtplib
from datetime import datetime
from email.message import EmailMessage
from zoneinfo import ZoneInfo

from app.core.config import get_settings

logger = logging.getLogger(__name__)


def _send_smtp_sync(to_email: str, subject: str, text_body: str, html_body: str) -> str:
    settings = get_settings()
    sender = settings.email_from or settings.smtp_user
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = sender
    msg["To"] = to_email
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as server:
        server.starttls()
        server.login(settings.smtp_user, settings.smtp_password)
        server.send_message(msg)
    return "sent"


async def send_request_summary_email(
    *,
    to_email: str,
    full_name: str,
    request_id: str,
    status_label: str,
    site_name: str,
    address: str,
    category: str,
    est_weight_kg: str,
    window_start: datetime,
    window_end: datetime,
    notes: str | None = None,
) -> str:
    """Send a summarised pickup request notification to the user's Gmail."""
    settings = get_settings()
    if not settings.email_enabled or not to_email:
        return "disabled"

    tz = ZoneInfo(settings.timezone)
    start_local = window_start.astimezone(tz)
    end_local = window_end.astimezone(tz)
    ref = f"#{request_id[:8]}"
    date_str = start_local.strftime("%d %b %Y")
    time_window = f"{start_local.strftime('%H:%M')} - {end_local.strftime('%H:%M')} IST"

    subject = f"[Mumbai Cloud Waste] Pickup Request {ref} ({status_label.upper()})"
    notes_line = notes.strip() if notes else "None"

    text_body = (
        f"Hello {full_name},\n\n"
        f"Your waste pickup request has been received and summarised below:\n\n"
        f"  Reference ID : {ref} ({request_id})\n"
        f"  Status       : {status_label.upper()}\n"
        f"  Location     : {site_name}\n"
        f"  Address      : {address}\n"
        f"  Category     : {category.upper()}\n"
        f"  Est. Weight  : {est_weight_kg} kg\n"
        f"  Pickup Date  : {date_str}\n"
        f"  Time Window  : {time_window}\n"
        f"  Notes        : {notes_line}\n\n"
        f"You will receive updates as a collector truck is assigned and dispatched.\n"
        f"— Mumbai Cloud Waste Management\n"
    )

    rows = [
        ("Location", html.escape(site_name)),
        ("Address", html.escape(address)),
        ("Waste Category", html.escape(category.upper())),
        ("Estimated Weight", f"{html.escape(est_weight_kg)} kg"),
        ("Pickup Date", html.escape(date_str)),
        ("Time Window", html.escape(time_window)),
        ("Notes", html.escape(notes_line)),
    ]
    rows_html = "".join(
        f'<tr><td style="padding:6px 0;color:#64748b;">{label}</td>'
        f'<td style="padding:6px 0;font-weight:600;">{val}</td></tr>'
        for label, val in rows
    )
    html_body = (
        '<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;'
        'margin:auto;border:1px solid #e2e8f0;border-radius:12px;padding:20px;color:#0f172a;">'
        f'<h2 style="margin:0 0 8px;color:#059669;">Pickup Request Summary {html.escape(ref)}</h2>'
        f'<p style="margin:0 0 16px;font-size:14px;color:#475569;">'
        f"Hello {html.escape(full_name)}, your waste collection request is now "
        f"<strong>{html.escape(status_label.upper())}</strong>.</p>"
        f'<table style="width:100%;border-collapse:collapse;font-size:13px;">{rows_html}</table>'
        '<p style="margin:16px 0 0;font-size:12px;color:#64748b;">'
        "Mumbai Cloud Waste Management · Self-Hosted Cloud Server</p>"
        "</div>"
    )

    if not settings.smtp_user or not settings.smtp_password:
        logger.info("[GMAIL MOCK] To=%s | Subject=%s\n%s", to_email, subject, text_body)
        return "mock_sent"

    try:
        return await asyncio.to_thread(_send_smtp_sync, to_email, subject, text_body, html_body)
    except Exception as exc:
        logger.warning("Failed to send Gmail summary to %s: %s", to_email, exc)
        return "failed"
