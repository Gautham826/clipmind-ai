"""
Outgoing email. With SMTP settings in .env the message is sent for real;
without them it is printed to the backend terminal, so features that send
mail (like password reset) still work on a development machine.
"""
import logging
import smtplib
import ssl
from email.message import EmailMessage

from app.core.config import settings

logger = logging.getLogger("clipmind.mailer")


def email_configured() -> bool:
    return bool(settings.smtp_host)


def send_email(to: str, subject: str, text: str, html: str | None = None) -> None:
    """Send one email. Never raises: a mail failure is logged, not shown to the user."""
    if not email_configured():
        banner = "=" * 72
        print(f"\n{banner}\n[ClipMind] Email not configured (SMTP_HOST is empty), so here it is:\n"
              f"  To:      {to}\n  Subject: {subject}\n\n{text}\n{banner}\n", flush=True)
        return

    msg = EmailMessage()
    msg["From"] = settings.smtp_from or settings.smtp_user
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(text)
    if html:
        msg.add_alternative(html, subtype="html")

    try:
        if settings.smtp_port == 465:
            with smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, context=ssl.create_default_context(), timeout=20) as s:
                if settings.smtp_user:
                    s.login(settings.smtp_user, settings.smtp_password)
                s.send_message(msg)
        else:
            with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=20) as s:
                if settings.smtp_use_tls:
                    s.starttls(context=ssl.create_default_context())
                if settings.smtp_user:
                    s.login(settings.smtp_user, settings.smtp_password)
                s.send_message(msg)
    except Exception:  # noqa: BLE001 - any SMTP/network problem
        logger.exception("Could not send email to %s", to)
