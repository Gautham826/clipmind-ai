"""
Download a video's results as PDF, Word (.docx) or plain text.

All three formats are built from the same outline (title, details, summary,
keywords, key moments, transcript), so they always contain the same thing.
The PDF uses the bundled Noto fonts with text shaping, so Tamil and other
Indic text is drawn correctly; Word files leave shaping to Word itself.

fpdf2 / python-docx are imported only when a file is generated, so a server
that hasn't installed them yet still starts (and says what to install).
"""
import io
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Optional
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

from app.models.transcript import Transcript
from app.models.video import Video, VideoSourceType
from app.services.languages import clean_text, language_name

FONT_DIR = Path(__file__).resolve().parent.parent / "assets" / "fonts"
SECTIONS = ("summary", "moments", "insights", "transcript")
FORMATS = {
    "pdf": ("application/pdf", "pdf"),
    "docx": ("application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"),
    "txt": ("text/plain; charset=utf-8", "txt"),
}

PURPLE = (123, 44, 191)
GREY = (95, 99, 104)
DARK = (31, 31, 31)


class ExportUnavailable(RuntimeError):
    """The PDF/Word library isn't installed on this server."""


def fmt_time(seconds) -> str:
    if seconds is None:
        return ""
    total = int(float(seconds))
    h, rem = divmod(total, 3600)
    m, s = divmod(rem, 60)
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"


def youtube_at(url: Optional[str], seconds) -> Optional[str]:
    """The YouTube link jumping to `seconds`, or None for non-YouTube videos."""
    if not url or seconds is None:
        return None
    parts = urlparse(url)
    if "youtu" not in parts.netloc:
        return None
    query = [(k, v) for k, v in parse_qsl(parts.query) if k not in ("t", "start")]
    query.append(("t", f"{int(float(seconds))}s"))
    return urlunparse(parts._replace(query=urlencode(query)))


def tone_score(v) -> str:
    try:
        v = float(v)
    except (TypeError, ValueError):
        v = 0.0
    return f"{v:+.2f}"


def tone_bar(score) -> str:
    """Text bar for plain-text exports: ----|++++ (negative left, positive right)."""
    try:
        n = round(max(-1.0, min(1.0, float(score))) * 5)
    except (TypeError, ValueError):
        n = 0
    return ("-" * -n).rjust(5) + "|" + ("+" * n).ljust(5)


def safe_filename(title: str, ext: str) -> str:
    """ASCII file name that works on Windows, macOS and in every browser."""
    ascii_title = unicodedata.normalize("NFKD", title).encode("ascii", "ignore").decode()
    slug = re.sub(r"[^A-Za-z0-9]+", "-", ascii_title).strip("-")[:80] or "video"
    return f"{slug}-clipmind.{ext}"


# --------------------------------------------------------------- outline

@dataclass
class Moment:
    start: Optional[float]
    end: Optional[float]
    title: str
    description: str
    link: Optional[str] = None

    @property
    def stamp(self) -> str:
        if self.start is None:
            return ""
        return f"{fmt_time(self.start)} - {fmt_time(self.end)}" if self.end is not None else fmt_time(self.start)


@dataclass
class Outline:
    title: str
    details: list[tuple[str, str]]
    sections: tuple[str, ...]
    summary_short: str = ""
    summary: str = ""
    keywords: list[str] = field(default_factory=list)
    moments: list[Moment] = field(default_factory=list)
    lines: list[tuple[str, str]] = field(default_factory=list)  # (timestamp, text)
    transcript_text: str = ""
    # Chapters, highlights and tone (when the video has been analysed)
    chapters: list[dict] = field(default_factory=list)
    highlights: list[dict] = field(default_factory=list)
    tone: Optional[dict] = None


def build_outline(video: Video, transcript: Optional[Transcript], sections: tuple[str, ...]) -> Outline:
    youtube = video.source_type == VideoSourceType.YOUTUBE_URL
    details = [("Source", "YouTube" if youtube else "File upload")]
    if youtube and video.source_url:
        details.append(("Link", video.source_url))
    if video.duration_seconds:
        details.append(("Length", fmt_time(video.duration_seconds)))
    lang = (transcript.language if transcript else None) or video.spoken_language
    if lang:
        details.append(("Language", f"{language_name(lang)} ({lang})" if language_name(lang) != lang else lang))
    if video.created_at:
        details.append(("Added", video.created_at.strftime("%d %b %Y")))
    details.append(("Exported", datetime.now().strftime("%d %b %Y, %H:%M")))

    out = Outline(title=video.title, details=details, sections=sections)
    if "summary" in sections:
        out.summary_short = clean_text(video.summary_short)
        out.summary = clean_text(video.summary)
        out.keywords = [clean_text(k) for k in (video.keywords or []) if clean_text(k)]
    if "moments" in sections:
        for m in video.key_moments or []:
            start = m.get("start_time", m.get("timestamp"))
            out.moments.append(Moment(
                start=start, end=m.get("end_time"),
                title=clean_text(str(m.get("title") or "")) or "Key moment",
                description=clean_text(str(m.get("description") or "")),
                link=youtube_at(video.source_url, start) if youtube else None,
            ))
    if "insights" in sections and video.insights:
        ins = video.insights or {}
        out.chapters = [c for c in ins.get("chapters") or [] if c.get("title")]
        out.highlights = [h for h in ins.get("highlights") or [] if h.get("title")]
        out.tone = ins.get("sentiment") or None
    if "transcript" in sections and transcript:
        segs = transcript.segments or []
        if segs:
            out.lines = [(fmt_time(s.get("start")), clean_text(str(s.get("text") or ""))) for s in segs if clean_text(str(s.get("text") or ""))]
        else:
            out.transcript_text = clean_text(transcript.transcript)
    return out


# --------------------------------------------------------------- text

def to_txt(o: Outline) -> bytes:
    rule = "=" * 64
    parts = [o.title, rule]
    parts += [f"{k}: {v}" for k, v in o.details]
    if "summary" in o.sections:
        parts += ["", "SUMMARY", "-" * 7]
        if o.summary_short:
            parts += [o.summary_short, ""]
        parts.append(o.summary or "No summary yet.")
        if o.keywords:
            parts += ["", "Keywords: " + ", ".join(o.keywords)]
    if "moments" in o.sections:
        parts += ["", "KEY MOMENTS", "-" * 11]
        if not o.moments:
            parts.append("No key moments yet.")
        for i, m in enumerate(o.moments, 1):
            parts.append(f"{i}. [{m.stamp}] {m.title}")
            if m.description:
                parts.append(f"   {m.description}")
            if m.link:
                parts.append(f"   {m.link}")
    if o.chapters:
        parts += ["", "CHAPTERS", "-" * 8]
        for i, c in enumerate(o.chapters, 1):
            parts.append(f"{i}. [{fmt_time(c.get('start_time'))} - {fmt_time(c.get('end_time'))}] {c['title']}")
            if c.get("summary"):
                parts.append(f"   {c['summary']}")
    if o.highlights:
        parts += ["", "HIGHLIGHTS", "-" * 10]
        for h in o.highlights:
            parts.append(f"* [{fmt_time(h.get('start_time'))}] {h['title']}")
            if h.get("quote"):
                parts.append(f"   \u201c{h['quote']}\u201d")
    if o.tone and o.tone.get("timeline"):
        parts += ["", "TONE OVER TIME", "-" * 14, f"Overall: {str(o.tone.get('overall', 'neutral')).capitalize()} ({tone_score(o.tone.get('overall_score'))})"]
        for t in o.tone["timeline"]:
            mood = f" ({t['mood']})" if t.get("mood") else ""
            parts.append(f"  {fmt_time(t['start_time'])}-{fmt_time(t['end_time'])}  {tone_bar(t.get('score', 0))}  {t.get('label', '')}{mood}")
    if "transcript" in o.sections:
        parts += ["", "TRANSCRIPT", "-" * 10]
        if o.lines:
            parts += [f"[{t}] {text}" for t, text in o.lines]
        else:
            parts.append(o.transcript_text or "No transcript yet.")
    parts += ["", rule, "Generated by ClipMind AI"]
    # BOM so Notepad on older Windows opens Tamil text as UTF-8.
    return ("﻿" + "\r\n".join(parts) + "\r\n").encode("utf-8")


# --------------------------------------------------------------- word

def to_docx(o: Outline) -> bytes:
    try:
        from docx import Document
        from docx.enum.text import WD_BREAK
        from docx.shared import Pt, RGBColor
    except ImportError as exc:  # pragma: no cover - depends on install
        raise ExportUnavailable("python-docx") from exc

    doc = Document()
    normal = doc.styles["Normal"]
    normal.font.name = "Calibri"
    normal.font.size = Pt(11)
    for name in ("Title", "Heading 1", "Heading 2"):
        doc.styles[name].font.color.rgb = RGBColor(*PURPLE)

    doc.add_heading(o.title, level=0)
    info = doc.add_paragraph()
    for i, (k, v) in enumerate(o.details):
        run = info.add_run(f"{k}: ")
        run.bold = True
        info.add_run(v)
        if i < len(o.details) - 1:
            info.add_run().add_break(WD_BREAK.LINE)

    if "summary" in o.sections:
        doc.add_heading("Summary", level=1)
        if o.summary_short:
            p = doc.add_paragraph()
            p.add_run(o.summary_short).italic = True
        doc.add_paragraph(o.summary or "No summary yet.")
        if o.keywords:
            p = doc.add_paragraph()
            p.add_run("Keywords: ").bold = True
            p.add_run(", ".join(o.keywords))

    if "moments" in o.sections:
        doc.add_heading("Key moments", level=1)
        if not o.moments:
            doc.add_paragraph("No key moments yet.")
        for m in o.moments:
            p = doc.add_paragraph(style="List Number")
            stamp = p.add_run(f"[{m.stamp}]  ")
            stamp.bold = True
            stamp.font.color.rgb = RGBColor(*PURPLE)
            p.add_run(m.title).bold = True
            if m.description:
                p.add_run().add_break(WD_BREAK.LINE)
                p.add_run(m.description)
            if m.link:
                p.add_run().add_break(WD_BREAK.LINE)
                link = p.add_run(m.link)
                link.font.size = Pt(9)
                link.font.color.rgb = RGBColor(*GREY)

    if o.chapters:
        doc.add_heading("Chapters", level=1)
        for c in o.chapters:
            p = doc.add_paragraph(style="List Number")
            stamp = p.add_run(f"[{fmt_time(c.get('start_time'))} - {fmt_time(c.get('end_time'))}]  ")
            stamp.bold = True
            stamp.font.color.rgb = RGBColor(*PURPLE)
            p.add_run(c["title"]).bold = True
            if c.get("summary"):
                p.add_run().add_break(WD_BREAK.LINE)
                p.add_run(c["summary"])
    if o.highlights:
        doc.add_heading("Highlights", level=1)
        for h in o.highlights:
            p = doc.add_paragraph(style="List Bullet")
            stamp = p.add_run(f"[{fmt_time(h.get('start_time'))}]  ")
            stamp.bold = True
            stamp.font.color.rgb = RGBColor(*PURPLE)
            p.add_run(h["title"]).bold = True
            if h.get("quote"):
                p.add_run().add_break(WD_BREAK.LINE)
                p.add_run(f"\u201c{h['quote']}\u201d").italic = True
            if h.get("reason"):
                p.add_run().add_break(WD_BREAK.LINE)
                p.add_run(h["reason"])
    if o.tone and o.tone.get("timeline"):
        doc.add_heading("Tone over time", level=1)
        p = doc.add_paragraph()
        p.add_run("Overall: ").bold = True
        p.add_run(f"{str(o.tone.get('overall', 'neutral')).capitalize()} ({tone_score(o.tone.get('overall_score'))})")
        table = doc.add_table(rows=1, cols=3)
        table.style = "Light List Accent 1"
        for cell, text in zip(table.rows[0].cells, ("Time", "Tone", "Mood")):
            cell.text = text
        for t in o.tone["timeline"]:
            row = table.add_row().cells
            row[0].text = f"{fmt_time(t['start_time'])} - {fmt_time(t['end_time'])}"
            row[1].text = f"{str(t.get('label', '')).capitalize()} ({tone_score(t.get('score'))})"
            row[2].text = str(t.get("mood") or "")

    if "transcript" in o.sections:
        doc.add_heading("Transcript", level=1)
        if o.lines:
            for t, text in o.lines:
                p = doc.add_paragraph()
                p.paragraph_format.space_after = Pt(2)
                stamp = p.add_run(f"{t}   ")
                stamp.font.color.rgb = RGBColor(*GREY)
                stamp.font.size = Pt(9)
                p.add_run(text)
        else:
            doc.add_paragraph(o.transcript_text or "No transcript yet.")

    footer = doc.sections[0].footer.paragraphs[0]
    footer.text = "Generated by ClipMind AI"
    footer.runs[0].font.size = Pt(8)
    footer.runs[0].font.color.rgb = RGBColor(*GREY)

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


# --------------------------------------------------------------- pdf

def to_pdf(o: Outline) -> bytes:
    try:
        from fpdf import FPDF
    except ImportError as exc:  # pragma: no cover - depends on install
        raise ExportUnavailable("fpdf2") from exc

    class Doc(FPDF):
        def footer(self):
            self.set_y(-13)
            self.set_font("Noto", "", 8)
            self.set_text_color(*GREY)
            self.cell(0, 6, "Generated by ClipMind AI", align="L")
            self.cell(0, 6, f"Page {self.page_no()} of {{nb}}", align="R")

    pdf = Doc(format="A4")
    pdf.set_margins(18, 18, 18)
    pdf.set_auto_page_break(True, margin=18)
    pdf.set_title(o.title)
    pdf.set_creator("ClipMind AI")
    for family, subset in (("Noto", "latin"), ("NotoExt", "latin-ext"), ("NotoTamil", "tamil-tamil")):
        pdf.add_font(family, "", str(FONT_DIR / f"noto-sans-{subset}-400-normal.ttf"))
        pdf.add_font(family, "B", str(FONT_DIR / f"noto-sans-{subset}-700-normal.ttf"))
    pdf.set_fallback_fonts(["NotoExt", "NotoTamil"], exact_match=False)
    try:
        pdf.set_text_shaping(True)  # needs uharfbuzz; without it Tamil vowel signs land in the wrong place
    except Exception:  # noqa: BLE001
        pass
    pdf.alias_nb_pages()
    pdf.add_page()

    def para(text, size=11, style="", color=DARK, h=None, gap=2, link=None):
        pdf.set_font("Noto", style, size)
        pdf.set_text_color(*color)
        pdf.multi_cell(0, h or size * 0.55, text, new_x="LMARGIN", new_y="NEXT", align="L", link=link or "")
        pdf.ln(gap)

    def heading(text):
        pdf.ln(3)
        para(text, 15, "B", PURPLE, gap=1)
        y = pdf.get_y()
        pdf.set_draw_color(*PURPLE)
        pdf.set_line_width(0.4)
        pdf.line(pdf.l_margin, y, pdf.l_margin + 30, y)
        pdf.ln(3)

    para(o.title, 20, "B", DARK, h=10, gap=3)
    for k, v in o.details:
        pdf.set_font("Noto", "B", 9)
        pdf.set_text_color(*GREY)
        pdf.cell(22, 5, f"{k}:")
        pdf.set_font("Noto", "", 9)
        pdf.multi_cell(0, 5, v, new_x="LMARGIN", new_y="NEXT", align="L", link=v if k == "Link" else "")
    pdf.ln(2)

    if "summary" in o.sections:
        heading("Summary")
        if o.summary_short:
            para(o.summary_short, 11, "B", DARK, gap=3)
        para(o.summary or "No summary yet.", 11, "", DARK, h=6, gap=3)
        if o.keywords:
            para("Keywords: " + ", ".join(o.keywords), 10, "", GREY)

    if "moments" in o.sections:
        heading("Key moments")
        if not o.moments:
            para("No key moments yet.", 11, "", GREY)
        for i, m in enumerate(o.moments, 1):
            para(f"{i}.  {m.stamp}", 9, "B", PURPLE, h=5, gap=0, link=m.link)
            para(m.title, 12, "B", DARK, h=6, gap=0)
            if m.description:
                para(m.description, 10, "", GREY, h=5.2, gap=0)
            pdf.ln(3)

    if o.chapters:
        heading("Chapters")
        for i, c in enumerate(o.chapters, 1):
            para(f"{i}.  {fmt_time(c.get('start_time'))} - {fmt_time(c.get('end_time'))}", 9, "B", PURPLE, h=5, gap=0)
            para(c["title"], 12, "B", DARK, h=6, gap=0)
            if c.get("summary"):
                para(c["summary"], 10, "", GREY, h=5.2, gap=0)
            pdf.ln(3)
    if o.highlights:
        heading("Highlights")
        for h in o.highlights:
            para(fmt_time(h.get("start_time")), 9, "B", PURPLE, h=5, gap=0)
            para(h["title"], 12, "B", DARK, h=6, gap=0)
            if h.get("quote"):
                para(f"\u201c{h['quote']}\u201d", 10, "", DARK, h=5.4, gap=0)
            if h.get("reason"):
                para(h["reason"], 10, "", GREY, h=5.2, gap=0)
            pdf.ln(3)
    if o.tone and o.tone.get("timeline"):
        heading("Tone over time")
        para(f"Overall: {str(o.tone.get('overall', 'neutral')).capitalize()} ({tone_score(o.tone.get('overall_score'))})", 11, "B", DARK, gap=2)
        # Bar chart: above the line = positive, below = negative.
        timeline = o.tone["timeline"]
        chart_w, chart_h = pdf.w - pdf.l_margin - pdf.r_margin, 36
        if pdf.get_y() + chart_h + 12 > pdf.h - pdf.b_margin:
            pdf.add_page()
        x0, y0 = pdf.l_margin, pdf.get_y()
        mid = y0 + chart_h / 2
        total = timeline[-1]["end_time"] or 1
        pdf.set_draw_color(200, 200, 200)
        pdf.line(x0, mid, x0 + chart_w, mid)
        for t in timeline:
            score = max(-1.0, min(1.0, float(t.get("score") or 0)))
            x = x0 + chart_w * t["start_time"] / total
            w = max(chart_w * (t["end_time"] - t["start_time"]) / total - 1, 0.8)
            bh = max(abs(score) * (chart_h / 2 - 2), 0.6)
            color = (22, 200, 130) if score > 0.2 else (230, 90, 90) if score < -0.2 else (160, 160, 160)
            pdf.set_fill_color(*color)
            pdf.rect(x, mid - bh if score >= 0 else mid, w, bh, style="F")
        pdf.set_y(y0 + chart_h + 1)
        pdf.set_font("Noto", "", 8)
        pdf.set_text_color(*GREY)
        pdf.cell(chart_w / 2, 4, "0:00")
        pdf.cell(chart_w / 2, 4, fmt_time(total), align="R", new_x="LMARGIN", new_y="NEXT")
        pdf.cell(0, 4, "Green = positive, red = negative, grey = neutral", new_x="LMARGIN", new_y="NEXT")
        pdf.ln(2)

    if "transcript" in o.sections:
        heading("Transcript")
        if o.lines:
            for t, text in o.lines:
                pdf.set_font("Noto", "B", 8)
                pdf.set_text_color(*PURPLE)
                pdf.cell(16, 5.4, t)
                pdf.set_font("Noto", "", 10)
                pdf.set_text_color(*DARK)
                pdf.multi_cell(0, 5.4, text, new_x="LMARGIN", new_y="NEXT", align="L")
                pdf.ln(0.8)
        else:
            para(o.transcript_text or "No transcript yet.", 10, "", DARK, h=5.4)

    return bytes(pdf.output())


def render(video: Video, transcript: Optional[Transcript], fmt: str, sections: tuple[str, ...]) -> tuple[bytes, str, str]:
    """(file bytes, media type, file name)."""
    media_type, ext = FORMATS[fmt]
    outline = build_outline(video, transcript, sections)
    data = {"pdf": to_pdf, "docx": to_docx, "txt": to_txt}[fmt](outline)
    return data, media_type, safe_filename(video.title, ext)
