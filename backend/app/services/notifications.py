import json
import logging
import uuid
from datetime import UTC, datetime
from typing import Any

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.enums import NotificationChannel
from app.models.tables import Notification

logger = logging.getLogger(__name__)


async def _send_whatsapp_message(to_number: str, text_body: str) -> tuple[str, str | None]:
    """Send WhatsApp message via configured provider. Returns (delivery_status, external_ref)."""
    settings = get_settings()
    provider = settings.whatsapp_provider.lower()

    if provider == "meta" and settings.whatsapp_access_token and settings.whatsapp_phone_number_id:
        url = f"https://graph.facebook.com/v20.0/{settings.whatsapp_phone_number_id}/messages"
        headers = {"Authorization": f"Bearer {settings.whatsapp_access_token}"}
        payload: dict[str, Any] = {
            "messaging_product": "whatsapp",
            "to": to_number.lstrip("+"),
            "type": "text",
            "text": {"body": text_body},
        }
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(url, headers=headers, json=payload)
            if resp.is_success:
                data = resp.json()
                msg_id = data.get("messages", [{}])[0].get("id")
                return "sent", msg_id
            logger.warning("Meta WhatsApp API error %s: %s", resp.status_code, resp.text)
            return "failed", None

    if provider == "twilio":
        if not settings.twilio_account_sid or not settings.twilio_auth_token:
            logger.warning("WHATSAPP_PROVIDER=twilio but TWILIO_ACCOUNT_SID/AUTH_TOKEN missing")
            return "missing_credentials", None
        url = (
            f"https://api.twilio.com/2010-04-01/Accounts/"
            f"{settings.twilio_account_sid}/Messages.json"
        )
        cleaned = to_number.removeprefix("whatsapp:").replace(" ", "").replace("-", "")
        if len(cleaned) == 10 and cleaned.isdigit():
            cleaned = f"+91{cleaned}"
        elif not cleaned.startswith("+"):
            cleaned = f"+{cleaned}"
        wa_to = f"whatsapp:{cleaned}"
        data_payload: dict[str, str] = {"From": settings.twilio_whatsapp_from, "To": wa_to}
        if settings.twilio_content_sid:
            data_payload["ContentSid"] = settings.twilio_content_sid
            data_payload["ContentVariables"] = json.dumps({"1": text_body})
        else:
            data_payload["Body"] = text_body

        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(
                url,
                auth=(settings.twilio_account_sid, settings.twilio_auth_token),
                data=data_payload,
            )
            if resp.is_success:
                return "sent", resp.json().get("sid")
            logger.warning("Twilio WhatsApp error %s: %s", resp.status_code, resp.text)
            try:
                err = resp.json()
                return "failed", f"twilio-{err.get('code')}: {err.get('message')}"
            except Exception:
                return "failed", f"http-{resp.status_code}"

    # Local dev / college demo mock
    logger.info("[WHATSAPP MOCK] To=%s | %s", to_number, text_body)
    return "mock_sent", f"mock-{uuid.uuid4()}"


async def notify_user(
    db: AsyncSession,
    user_id: uuid.UUID,
    title: str,
    body: str,
    request_id: uuid.UUID | None = None,
    whatsapp_number: str | None = None,
) -> list[Notification]:
    """Always persist In-App notification FIRST, then dispatch WhatsApp."""
    created: list[Notification] = []

    in_app = Notification(
        user_id=user_id,
        request_id=request_id,
        channel=NotificationChannel.IN_APP,
        title=title,
        body=body,
        delivery_status="delivered",
        created_at=datetime.now(UTC),
    )
    db.add(in_app)
    await db.flush()
    created.append(in_app)

    if whatsapp_number:
        status_str, ext_ref = await _send_whatsapp_message(whatsapp_number, f"{title}: {body}")
        wa = Notification(
            user_id=user_id,
            request_id=request_id,
            channel=NotificationChannel.WHATSAPP,
            title=title,
            body=body,
            delivery_status=status_str,
            external_ref=ext_ref,
            created_at=datetime.now(UTC),
        )
        db.add(wa)
        await db.flush()
        created.append(wa)

    return created
