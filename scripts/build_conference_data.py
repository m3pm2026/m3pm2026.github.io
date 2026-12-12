"""Build the M3PM 2026 Conference Master Database and sanitized public PWA snapshot."""

from __future__ import annotations

import csv
import io
import json
import re
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import fitz
import openpyxl
from bs4 import BeautifulSoup
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from PIL import Image, ImageDraw, ImageFont, ImageOps
import requests

ROOT = Path(__file__).resolve().parent.parent
MASTER_DIR = ROOT / "master_sheet"
DOCS_DIR = ROOT / "docs"
DATA_DIR = DOCS_DIR / "data"
ICONS_DIR = DOCS_DIR / "icons"
AVATARS_DIR = DOCS_DIR / "avatars"

VOLUNTEER_SHEET_ID = "1VFywA_8bWWhjopQOidiI3M7KxG96Ms_IigQet8K9I-M"
VOLUNTEER_CSV_URL = (
    f"https://docs.google.com/spreadsheets/d/{VOLUNTEER_SHEET_ID}/export?format=csv&gid=0"
)
VOLUNTEER_IMPORTRANGE_FORMULA = (
    f'=IMPORTRANGE("https://docs.google.com/spreadsheets/d/{VOLUNTEER_SHEET_ID}/edit", "A1:G200")'
)

URLS = {
    "programmes": "https://mmmpm2026.in/page/programmes",
    "speakers": "https://mmmpm2026.in/page/speakers",
    "committees": "https://mmmpm2026.in/page/committees",
    "organizers": "https://mmmpm2026.in/page/organizers",
    "contact": "https://mmmpm2026.in/page/contact",
    "accomodation": "https://mmmpm2026.in/page/accomodation",
    "important_dates": "https://mmmpm2026.in/page/important-dates",
    "tech_committee_pdf": "https://mmmpm2026.in/uploads/media/1780061864_ef73279a3e7689e12f9a.pdf",
    "ansys_pdf": "https://mmmpm2026.in/uploads/media/1792127966_7931779cd4f682093c39.pdf",
    "greenland_pdf": "https://mmmpm2026.in/uploads/media/1793946779_354383174b4e167ce528.pdf",
    "wonder_pdf": "https://mmmpm2026.in/uploads/media/1793946800_75a1dea70616546cc847.pdf",
}

DAY_METADATA = [
    ("day1", "Day 1", "Thursday, 17 December 2026", "2026-12-17"),
    ("day2", "Day 2", "Friday, 18 December 2026", "2026-12-18"),
    ("day3", "Day 3", "Saturday, 19 December 2026", "2026-12-19"),
    ("day4", "Day 4", "Sunday, 20 December 2026", "2026-12-20"),
]

DEPT_NORMALIZATION = {
    "me": "Mechanical Engineering",
    "mechanical engg.": "Mechanical Engineering",
    "mechanical engg": "Mechanical Engineering",
    "mechanical engineering": "Mechanical Engineering",
    "mechnaical enegineering": "Mechanical Engineering",
    "ae": "Aerospace Engineering",
    "aerospace engineering": "Aerospace Engineering",
    "ch": "Chemical Engineering",
    "chemical engineering": "Chemical Engineering",
    "ccds": "Centre for Computational and Data Sciences (CCDS)",
    "cryogenic engg centre": "Cryogenic Engineering Centre",
    "ocean engineering and naval architecture": "Ocean Engineering and Naval Architecture",
}

CATEGORY_PRIORITY = {
    "Chief Guest": 1,
    "Chief Patron": 2,
    "Convener": 3,
    "Co-Convener": 4,
    "Secretary": 5,
    "Treasurer": 6,
    "Speaker": 7,
    "Technical Committee": 8,
    "Volunteer Leadership": 9,
    "Volunteer": 10,
}

GROUP_DESCRIPTIONS = {
    "Volunteer Head": ("Overall Campus & Operations", "Overall coordination across all volunteer teams and committees."),
    "Volunteer Co-Head 1": ("Overall Campus & Operations", "Co-head coordination across sessions, hospitality, and volunteer deployment."),
    "Volunteer Co-Head 2": ("Overall Campus & Operations", "Co-head coordination across registration and operations."),
    "Volunteer Tech Support": ("Tech & Digital Desk", "AV, digital directory, presentation slides, and technical troubleshooting."),
    "Female Participants Accommodation": ("SN/IG Hall & Partner Hotels", "Check-in support and room coordination for female participants."),
    "Male Participant Accommodation": ("RK Hall & Partner Hotels", "Check-in support and room coordination for male participants."),
    "Guest Hospitality": ("Kalidas / Guest Houses / Pickup", "VIP, chief guest, and speaker reception, local escort, and hospitality."),
    "Registration Desk": ("Main Registration Foyer", "Participant check-in, ID badges, conference kits, and helpdesk."),
    "Head of Technical Sessions": ("G + M + V3 + V4", "Overall supervision of all parallel technical and keynote halls."),
    "Session (Keynote + Paper) (Gargi)": ("Gargi Auditorium (G)", "Hall management, session timer, mic runners, and AV support in Gargi."),
    "Session (Keynote + Paper) (Maitreyi)": ("Maitreyi Auditorium (M)", "Hall management, session timer, mic runners, and AV support in Maitreyi."),
    "Session (Keynote + Paper) (V3)": ("V3 Hall", "Hall management, session timer, mic runners, and AV support in V3."),
    "Session (Keynote + Paper) (V4)": ("V4 Hall", "Hall management, session timer, mic runners, and AV support in V4."),
    "Inauguration + Plenary + Cultural (Male)": ("Kalidas Auditorium & Foyer", "Stage, seating, ushering, and guest movement for main auditorium events."),
    "Inauguration + Plenary + Cultural (Female)": ("Kalidas Auditorium & Foyer", "Stage, seating, ushering, and guest movement for main auditorium events."),
    "Poster Presentation": ("Foyer", "Poster boards, mounting pins, presenter check-in, and session flow."),
    "Ansys Workshop": ("Pre-Conference Workshop Venue", "Participant check-in, software/lab readiness, and ANSYS team coordination."),
    "Food": ("Dining / Foyer Refreshments", "Breakfast, lunch, tea breaks, and gala dinner logistics."),
}


def clean_space(value: str) -> str:
    return re.sub(r"\s+", " ", (value or "").strip())


def canonical_name_key(name: str) -> str:
    cleaned = clean_space(name).lower()
    cleaned = re.sub(r"^(prof\.?|dr\.?|shri\.?|mr\.?|ms\.?|mrs\.?)\s+", "", cleaned)
    cleaned = cleaned.replace(".", " ")
    return re.sub(r"\s+", " ", cleaned).strip()


def normalize_department(raw: str) -> str:
    cleaned = clean_space(raw)
    if not cleaned:
        return ""
    return DEPT_NORMALIZATION.get(cleaned.lower(), cleaned)


def clean_phone(raw: str) -> str:
    digits = re.sub(r"\D", "", raw or "")
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    if len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    return digits


def format_whatsapp(phone_digits: str) -> str:
    if len(phone_digits) == 10:
        return f"91{phone_digits}"
    return phone_digits


def clean_email(raw: str) -> str:
    email = clean_space(raw)
    if email.lower().endswith("@gmai.com"):
        email = email[:-9] + "@gmail.com"
    return email


def slugify_id(prefix: str, text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return f"{prefix}-{slug[:48]}" if slug else prefix


def fetch_text(url: str) -> str:
    resp = requests.get(url, timeout=25)
    resp.raise_for_status()
    resp.encoding = resp.encoding or "utf-8"
    return resp.text


def fetch_pdf_text(url: str) -> str:
    resp = requests.get(url, timeout=25)
    resp.raise_for_status()
    doc = fitz.open(stream=resp.content, filetype="pdf")
    return "\n".join(page.get_text() for page in doc)


class PeopleRegistry:
    """Deduplicates and merges person entries across website, PDFs, and volunteer sheet."""

    def __init__(self) -> None:
        self.records: dict[str, dict[str, Any]] = {}
        self.order: list[str] = []

    def add(
        self,
        *,
        name: str,
        category: str,
        role: str = "",
        group: str = "",
        department: str = "",
        institute: str = "",
        phone: str = "",
        email: str = "",
        roll_id: str = "",
        public_notes: str = "",
        ops_notes: str = "",
        source: str = "",
        raw_photo_url: str = "",
        linkedin_url: str = "",
        scholar_url: str = "",
        paper_id: str = "",
    ) -> str:
        display_name = clean_space(name)
        if not display_name:
            return ""
        key = canonical_name_key(display_name)
        in_phone = clean_phone(phone)
        in_roll = clean_space(roll_id)
        if key in self.records:
            existing = self.records[key]
            phone_conflict = bool(in_phone and existing["phone"] and in_phone != existing["phone"])
            roll_conflict = bool(in_roll and existing["roll_id"] and in_roll.lower() != existing["roll_id"].lower())
            if phone_conflict or roll_conflict:
                key = f"{key}::{in_roll or in_phone}"
        if key not in self.records:
            pid = f"P{len(self.order) + 1:03d}"
            self.records[key] = {
                "person_id": pid,
                "name": display_name,
                "categories": [],
                "roles": [],
                "groups": [],
                "departments": [],
                "institutes": [],
                "phone": "",
                "whatsapp": "",
                "email": "",
                "roll_id": "",
                "public_notes": [],
                "ops_notes": [],
                "sources": [],
                "raw_photo_url": "",
                "photo_url": "",
                "linkedin_url": "",
                "scholar_url": "",
                "paper_id": "",
            }
            self.order.append(key)

        rec = self.records[key]
        # Prefer honorific-rich display name when merging (e.g., Prof. Suman Chakraborty > Suman Chakraborty)
        if len(display_name) > len(rec["name"]) and any(
            display_name.lower().startswith(p) for p in ("prof.", "dr.", "shri.")
        ):
            rec["name"] = display_name

        for field, val in [
            ("categories", clean_space(category)),
            ("roles", clean_space(role)),
            ("groups", clean_space(group)),
            ("departments", normalize_department(department)),
            ("institutes", clean_space(institute)),
            ("public_notes", clean_space(public_notes)),
            ("ops_notes", clean_space(ops_notes)),
            ("sources", clean_space(source)),
        ]:
            if val and val not in rec[field]:
                rec[field].append(val)

        p_digits = clean_phone(phone)
        if p_digits and not rec["phone"]:
            rec["phone"] = p_digits
            rec["whatsapp"] = format_whatsapp(p_digits)

        e_clean = clean_email(email)
        if e_clean and not rec["email"]:
            rec["email"] = e_clean

        r_clean = clean_space(roll_id)
        if r_clean and not rec["roll_id"]:
            rec["roll_id"] = r_clean

        photo_clean = clean_space(raw_photo_url)
        if photo_clean:
            existing_photo = rec["raw_photo_url"]
            if not existing_photo:
                rec["raw_photo_url"] = photo_clean
            elif existing_photo.lower().endswith(".png") and photo_clean.lower().endswith((".jpg", ".jpeg")):
                rec["raw_photo_url"] = photo_clean

        for single_field, val in [
            ("linkedin_url", clean_space(linkedin_url)),
            ("scholar_url", clean_space(scholar_url)),
            ("paper_id", clean_space(paper_id)),
        ]:
            if val and not rec[single_field]:
                rec[single_field] = val

        return rec["person_id"]

    def export(self) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = []
        for key in self.order:
            rec = self.records[key]
            cats = sorted(rec["categories"], key=lambda c: CATEGORY_PRIORITY.get(c, 99))
            primary_cat = cats[0] if cats else "Team"
            dept_affil = "; ".join(rec["departments"])
            inst = "; ".join(rec["institutes"])
            out.append(
                {
                    "person_id": rec["person_id"],
                    "name": rec["name"],
                    "primary_category": primary_cat,
                    "all_categories": cats,
                    "roles": rec["roles"],
                    "groups": rec["groups"],
                    "department_or_affiliation": dept_affil,
                    "institute": inst,
                    "phone": rec["phone"],
                    "whatsapp": rec["whatsapp"],
                    "email": rec["email"],
                    "roll_id": rec["roll_id"],
                    "public_notes": "; ".join(rec["public_notes"]),
                    "ops_notes": "; ".join(rec["ops_notes"]),
                    "source": ", ".join(rec["sources"]),
                    "raw_photo_url": rec["raw_photo_url"],
                    "photo_url": rec["photo_url"],
                    "linkedin_url": rec["linkedin_url"],
                    "scholar_url": rec["scholar_url"],
                    "paper_id": rec["paper_id"],
                }
            )
        return out


def parse_speakers_and_committees(registry: PeopleRegistry) -> None:
    # Speakers page
    soup_sp = BeautifulSoup(fetch_text(URLS["speakers"]), "html.parser")
    cg_box = soup_sp.select_one(".one-section .item")
    if cg_box:
        h5 = cg_box.find("h5")
        cg_img = cg_box.find("img")
        cg_photo = clean_space(cg_img.get("src", "")) if cg_img else ""
        cg_name = clean_space(h5.get_text(" ", strip=True)) if h5 else ""
        full_lines = [clean_space(x) for x in cg_box.get_text("\n", strip=True).splitlines() if clean_space(x)]
        affil = ", ".join([x for x in full_lines if x != cg_name])
        registry.add(
            name=cg_name,
            category="Chief Guest",
            role="Chief Guest (Inaugural Ceremony)",
            department=affil,
            institute="Government of India",
            raw_photo_url=cg_photo,
            source="mmmpm2026.in/page/speakers",
        )

    for card in soup_sp.select(".speaker-card"):
        h3 = card.find("h3")
        p = card.find("p")
        img = card.find("img")
        sp_photo = clean_space(img.get("src", "")) if img else ""
        sp_name = clean_space(h3.get_text(" ", strip=True)) if h3 else ""
        affil_raw = clean_space(p.get_text(" ", strip=True)) if p else ""
        affil_clean = affil_raw.replace("Univesrity", "University")
        parts = [clean_space(part) for part in affil_clean.split(",") if clean_space(part)]
        dept = ", ".join(parts[:-1]) if len(parts) > 1 else affil_clean
        inst = parts[-1] if len(parts) > 1 else ""
        if "Director," in affil_clean:
            dept = "Director"
            inst = "Indian Institute of Technology Kharagpur"
        elif "Ansys" in affil_clean:
            dept = affil_clean
            inst = "Ansys (part of Synopsys)"
        registry.add(
            name=sp_name,
            category="Speaker",
            role="Invited / Keynote Speaker",
            department=dept,
            institute=inst,
            raw_photo_url=sp_photo,
            source="mmmpm2026.in/page/speakers",
        )

    # Committees page
    soup_cm = BeautifulSoup(fetch_text(URLS["committees"]), "html.parser")
    legend_to_cat = {
        "Chief Patron": ("Chief Patron", "Chief Patron"),
        "Convener": ("Convener", "Conference Convener"),
        "Co-Conveners": ("Co-Convener", "Conference Co-Convener"),
        "Secretaries": ("Secretary", "Organizing Secretary"),
        "Treasurers": ("Treasurer", "Conference Treasurer"),
    }
    for fs in soup_cm.select("fieldset"):
        legend = fs.find("legend")
        if not legend:
            continue
        leg_text = clean_space(legend.get_text(" ", strip=True))
        cat, role = legend_to_cat.get(leg_text, (leg_text, leg_text))
        for item in fs.select(".item"):
            h5 = item.find("h5")
            if not h5:
                continue
            img = item.find("img")
            cm_photo = clean_space(img.get("src", "")) if img else ""
            cname = clean_space(h5.get_text(" ", strip=True))
            extra = [
                clean_space(x)
                for x in item.get_text("\n", strip=True).splitlines()
                if clean_space(x) and clean_space(x) != cname
            ]
            dept = extra[0] if extra else "Organizing Committee"
            registry.add(
                name=cname,
                category=cat,
                role=role,
                department=dept,
                institute="IIT Kharagpur",
                raw_photo_url=cm_photo,
                source="mmmpm2026.in/page/committees",
            )

    # Technical Committee PDF
    tc_text = fetch_pdf_text(URLS["tech_committee_pdf"])
    for raw_line in tc_text.splitlines():
        line = clean_space(raw_line)
        if not line or "M3PM 2026" in line:
            continue
        parts = [clean_space(p) for p in line.split(",")]
        if len(parts) >= 3:
            name = parts[0]
            dept = ", ".join(parts[1:-1])
            inst = parts[-1]
        elif len(parts) == 2:
            name, dept, inst = parts[0], parts[1], ""
        else:
            continue
        registry.add(
            name=name,
            category="Technical Committee",
            role="Technical Committee Member",
            department=dept,
            institute=inst,
            source="Technical Committee PDF",
        )


def parse_volunteers(registry: PeopleRegistry) -> tuple[list[dict[str, Any]], set[str], set[str]]:
    """Parse live volunteer Google Sheet CSV and return (groups, raw_phones, raw_emails)."""
    csv_text = fetch_text(VOLUNTEER_CSV_URL)
    reader = csv.reader(io.StringIO(csv_text))
    rows = list(reader)

    header_idx = None
    for idx, row in enumerate(rows):
        if row and clean_space(row[0]).lower().startswith("task / committee"):
            header_idx = idx
            break
    if header_idx is None:
        raise RuntimeError("Could not find header row in Volunteer Google Sheet CSV.")

    groups_map: dict[str, dict[str, Any]] = {}
    group_order: list[str] = []
    raw_phones: set[str] = set()
    raw_emails: set[str] = set()

    for row in rows[header_idx + 1 :]:
        padded = row + [""] * max(0, 8 - len(row))
        task = clean_space(padded[0])
        role = clean_space(padded[1])
        name_cell = clean_space(padded[2])
        roll_id = clean_space(padded[3])
        dept = normalize_department(padded[4])
        phone_raw = clean_space(padded[5])
        email_raw = clean_email(padded[6])
        photo_raw = clean_space(padded[7])
        if not photo_raw.lower().startswith("http"):
            photo_raw = ""

        if not task:
            continue
        if task not in groups_map:
            zone, resp = GROUP_DESCRIPTIONS.get(
                task, ("Conference Venue", f"Volunteer operations for {task}.")
            )
            groups_map[task] = {
                "group_id": slugify_id("VG", task),
                "group_name": task,
                "zone_or_venue": zone,
                "main_volunteers": [],
                "co_volunteers": [],
                "filled_count": 0,
                "open_slots": 0,
                "reporting_time": "08:30 AM (Daily Briefing)",
                "responsibilities": resp,
                "ops_notes": "",
            }
            group_order.append(task)

        grp = groups_map[task]
        if not name_cell:
            grp["open_slots"] += 1
            continue

        if phone_raw:
            digits = clean_phone(phone_raw)
            if digits:
                raw_phones.add(digits)
        if email_raw:
            raw_emails.add(email_raw.lower())

        # Split multi-person entries joined with '+'
        split_names = [clean_space(n) for n in name_cell.split("+") if clean_space(n)]
        is_leadership = task in {
            "Volunteer Head",
            "Volunteer Co-Head 1",
            "Volunteer Co-Head 2",
            "Volunteer Tech Support",
            "Head of Technical Sessions",
        }
        effective_role = role or task
        cat = "Volunteer Leadership" if is_leadership else "Volunteer"

        for idx_name, individual_name in enumerate(split_names):
            # Only assign single phone/email when cell holds one person unless unambiguous
            assigned_phone = phone_raw if len(split_names) == 1 else ""
            assigned_email = email_raw if len(split_names) == 1 else ""
            assigned_roll = roll_id if len(split_names) == 1 else ""
            note = "Listed jointly in volunteer sheet; confirm individual phone." if len(split_names) > 1 else ""

            registry.add(
                name=individual_name,
                category=cat,
                role=f"{task} ({effective_role})" if effective_role != task else task,
                group=task,
                department=dept,
                institute="IIT Kharagpur",
                phone=assigned_phone,
                email=assigned_email,
                roll_id=assigned_roll,
                raw_photo_url=photo_raw if len(split_names) == 1 else "",
                ops_notes=note,
                source="Volunteer Google Sheet",
            )

            grp["filled_count"] += 1
            if "co-volunteer" in effective_role.lower():
                if individual_name not in grp["co_volunteers"]:
                    grp["co_volunteers"].append(individual_name)
            else:
                if individual_name not in grp["main_volunteers"]:
                    grp["main_volunteers"].append(individual_name)

    for gname in group_order:
        g = groups_map[gname]
        if g["open_slots"] > 0:
            g["ops_notes"] = f"{g['open_slots']} open co-volunteer/main slot(s) pending assignment."

    return [groups_map[g] for g in group_order], raw_phones, raw_emails


def expand_venue(code: str) -> str:
    c = clean_space(code)
    mapping = {
        "G": "Gargi Auditorium (G)",
        "M": "Maitreyi Auditorium (M)",
        "V3": "V3 Hall",
        "V4": "V4 Hall",
        "G+M": "Gargi Auditorium (G) + Maitreyi Auditorium (M)",
        "G + M + V3 + V4": "Gargi (G) + Maitreyi (M) + V3 + V4",
        "Kalidas Auditorium": "Kalidas Auditorium",
        "Kalidas Auditorium & Foyer": "Kalidas Auditorium & Foyer",
        "Foyer": "Kalidas Auditorium Foyer",
    }
    return mapping.get(c, c)


def infer_volunteer_groups(venue_code: str, session_title: str, fmt: str) -> list[str]:
    v = clean_space(venue_code).upper()
    s = f"{session_title} {fmt}".lower()
    groups: list[str] = []

    if "ansys" in s or "workshop" in s:
        groups.extend(["Ansys Workshop", "Registration Desk", "Volunteer Tech Support"])
    if "inaugur" in s or "plenary" in s or "cultural" in s or "kalidas" in v.lower():
        groups.extend(
            [
                "Inauguration + Plenary + Cultural (Male)",
                "Inauguration + Plenary + Cultural (Female)",
            ]
        )
    if "poster" in s:
        groups.append("Poster Presentation")
    if "dinner" in s or "lunch" in s:
        groups.append("Food")

    has_hall = any(tok in v for tok in ["G", "M", "V3", "V4"])
    if has_hall and "KALIDAS" not in v:
        if "closing" in s or "valedictory" in s:
            groups.extend(
                [
                    "Session (Keynote + Paper) (Gargi)",
                    "Inauguration + Plenary + Cultural (Male)",
                    "Inauguration + Plenary + Cultural (Female)",
                ]
            )
        else:
            groups.append("Head of Technical Sessions")
            if "G" in re.findall(r"\bG\b", v):
                groups.append("Session (Keynote + Paper) (Gargi)")
            if "M" in re.findall(r"\bM\b", v):
                groups.append("Session (Keynote + Paper) (Maitreyi)")
            if "V3" in v:
                groups.append("Session (Keynote + Paper) (V3)")
            if "V4" in v:
                groups.append("Session (Keynote + Paper) (V4)")

    if "registration" in s:
        groups.append("Registration Desk")

    # Preserve order without duplicates
    seen: set[str] = set()
    return [g for g in groups if not (g in seen or seen.add(g))]


def extract_paper_ids(text: str) -> list[str]:
    collapsed = re.sub(r"CONF-?2026-\s*(\d{4,5})", r"CONF-2026-\1", text)
    ids = re.findall(r"CONF-2026-\d{4,5}", collapsed)
    seen: set[str] = set()
    return [pid for pid in ids if not (pid in seen or seen.add(pid))]


def normalize_schedule_text(text: str) -> str:
    # Fix line-wrapped paper IDs and whitespace
    fixed = re.sub(r"CONF-?2026-\s*(\d{4,5})", r"CONF-2026-\1", text)
    fixed = fixed.replace("–", "-").replace("—", "-")
    lines = [clean_space(ln) for ln in fixed.splitlines() if clean_space(ln)]
    return "\n".join(lines)


def split_time_range(time_raw: str) -> tuple[str, str]:
    cleaned = clean_space(time_raw).replace("–", "-").replace("—", "-")
    if "-" in cleaned:
        parts = [clean_space(p) for p in cleaned.split("-", 1)]
        return parts[0], parts[1]
    if "onwards" in cleaned.lower():
        start = clean_space(re.sub(r"onwards", "", cleaned, flags=re.I))
        return start, "Onwards"
    return cleaned, ""


def parse_schedule() -> list[dict[str, Any]]:
    soup = BeautifulSoup(fetch_text(URLS["programmes"]), "html.parser")
    tables = soup.find_all("table")
    slots: list[dict[str, Any]] = []
    slot_num = 1

    # Pre-conference ANSYS Workshop on Day 1 from official PDF
    ansys_text = fetch_pdf_text(URLS["ansys_pdf"])
    ansys_lines = [clean_space(x) for x in ansys_text.splitlines() if clean_space(x)]
    morning_items: list[str] = []
    afternoon_items: list[str] = []
    bucket = None
    for idx, ln in enumerate(ansys_lines):
        if ln == "Morning":
            bucket = morning_items
            continue
        if ln == "Afternoon":
            bucket = afternoon_items
            continue
        if ln.startswith(("Lecture ", "Workshop ")) and idx + 1 < len(ansys_lines):
            title_next = ansys_lines[idx + 1]
            if bucket is not None:
                bucket.append(f"{ln} {title_next}")
    slots.append(
        {
            "slot_id": f"S{slot_num:03d}",
            "day_key": "day1",
            "day_label": "Day 1",
            "date": "Thursday, 17 December 2026",
            "start_time": "09:00",
            "end_time": "17:00",
            "format": "Pre-Conference Workshop",
            "session_title": "Pre-Conference Workshop on ANSYS Fluent Multiphysics Modeling",
            "tracks_summary": (
                "- Morning Lectures: Introduction to Ansys Fluent & Discovery, latest Fluent updates, and MSMD battery modeling.\n"
                "- Morning Hands-On Workshops: Geometry creation/repair in Discovery, Mixing Tee single-window workflow, and 1P3S battery cell & pack simulations.\n"
                "- Afternoon Sessions: Two-way FSI simulation of a hyper-elastic beam and dynamic meshing (store separation using overset approach).\n"
                "- Conducted By: Ansys (part of Synopsys) & infinipoint.ai (Shri. Vivek Kumar, connect@infinipoint.ai)."
            ),
            "paper_ids": [],
            "venue_code": "Workshop Venue",
            "venue_full": "Pre-Conference Workshop Venue (IIT Kharagpur)",
            "linked_speakers": ["Shri. Vivek Kumar"],
            "linked_volunteer_groups": ["Ansys Workshop", "Registration Desk", "Volunteer Tech Support"],
            "public_notes": "Conducted by Ansys (part of Synopsys) & infinipoint.ai (connect@infinipoint.ai).",
            "ops_notes": "Coordinate lab readiness and participant check-in with Ansys Workshop main volunteers.",
        }
    )
    slot_num += 1

    for day_idx, tbl in enumerate(tables):
        if day_idx >= len(DAY_METADATA):
            break
        day_key, day_label, day_date, _ = DAY_METADATA[day_idx]
        for tr in tbl.find_all("tr")[1:]:
            cells = [c.get_text("\n", strip=True) for c in tr.find_all(["td", "th"])]
            if len(cells) < 4:
                continue
            time_raw, fmt_raw, body_raw, venue_raw = cells[:4]
            start_t, end_t = split_time_range(time_raw)
            fmt = clean_space(fmt_raw)
            body_clean = normalize_schedule_text(body_raw)
            body_lines = body_clean.splitlines()
            # Merge continuation lines that start with CONF- or numbers
            merged_lines: list[str] = []
            for ln in body_lines:
                if merged_lines and (
                    ln.startswith(("CONF-", "00"))
                    or (merged_lines[-1].endswith((",", "[", "(", "+", "Professor")) and not ln.startswith("Track"))
                ):
                    merged_lines[-1] = f"{merged_lines[-1]} {ln}"
                else:
                    merged_lines.append(ln)

            session_title = merged_lines[0] if merged_lines else fmt
            if session_title.endswith(":") and len(merged_lines) > 1:
                session_title = session_title.rstrip(":")
                tracks_summary = "\n".join(merged_lines[1:])
            else:
                tracks_summary = "\n".join(merged_lines)

            paper_ids = extract_paper_ids(body_clean)
            venue_code = clean_space(venue_raw)
            venue_full = expand_venue(venue_code)

            linked_speakers: list[str] = []
            if "ajay kumar sood" in body_clean.lower():
                linked_speakers.append("Prof. Ajay Kumar Sood")
            if "director, iit kharagpur" in body_clean.lower():
                linked_speakers.append("Prof. Suman Chakraborty")

            linked_groups = infer_volunteer_groups(venue_code, body_clean, fmt)

            slots.append(
                {
                    "slot_id": f"S{slot_num:03d}",
                    "day_key": day_key,
                    "day_label": day_label,
                    "date": day_date,
                    "start_time": start_t,
                    "end_time": end_t,
                    "format": fmt,
                    "session_title": session_title,
                    "tracks_summary": tracks_summary,
                    "paper_ids": paper_ids,
                    "venue_code": venue_code,
                    "venue_full": venue_full,
                    "linked_speakers": linked_speakers,
                    "linked_volunteer_groups": linked_groups,
                    "public_notes": "Tentative schedule from mmmpm2026.in; check updates at Registration Desk.",
                    "ops_notes": "Verify hall timer, AV, and volunteer attendance 20 minutes prior.",
                }
            )
            slot_num += 1

    return slots


def build_venues_info() -> list[dict[str, Any]]:
    return [
        {
            "item_id": "V001",
            "category": "Conference Helpline",
            "title": "M3PM 2026 Official Secretariat & Helpline",
            "location_or_code": "Kalidas Auditorium, IIT Kharagpur - 721302",
            "coordinates": "22.3164, 87.3106",
            "map_url": "https://www.google.com/maps/search/?api=1&query=22.3164,87.3106",
            "details": (
                "Organized jointly by the Departments of Mechanical Engineering, Aerospace Engineering, "
                "Civil Engineering, and Ocean Engineering and Naval Architecture, IIT Kharagpur."
            ),
            "official_contact": "Phone: 03222-282918 | Email: orgsecymech@mech.iitkgp.ac.in",
            "linked_volunteer_groups": ["Volunteer Head", "Volunteer Co-Head 1", "Registration Desk"],
        },
        {
            "item_id": "V002",
            "category": "Venue Hall",
            "title": "Kalidas Auditorium & Foyer",
            "location_or_code": "Kalidas Auditorium / Foyer",
            "coordinates": "22.3164, 87.3106",
            "map_url": "https://www.google.com/maps/search/?api=1&query=22.3164,87.3106",
            "details": "Hosts Inaugural Ceremony, Plenary Lecture, Poster Sessions 1 & 2, and Cultural Program & Gala Dinner.",
            "official_contact": "03222-282918",
            "linked_volunteer_groups": [
                "Inauguration + Plenary + Cultural (Male)",
                "Inauguration + Plenary + Cultural (Female)",
                "Poster Presentation",
                "Food",
            ],
        },
        {
            "item_id": "V003",
            "category": "Venue Hall",
            "title": "Gargi Auditorium (G)",
            "location_or_code": "G",
            "coordinates": "22.3164, 87.3106",
            "map_url": "https://www.google.com/maps/search/?api=1&query=22.3164,87.3106",
            "details": "Parallel Keynote, Technical & Contributed Sessions, plus Day 4 Valedictory & Closing Ceremony.",
            "official_contact": "03222-282918",
            "linked_volunteer_groups": ["Head of Technical Sessions", "Session (Keynote + Paper) (Gargi)"],
        },
        {
            "item_id": "V004",
            "category": "Venue Hall",
            "title": "Maitreyi Auditorium (M)",
            "location_or_code": "M",
            "coordinates": "22.3164, 87.3106",
            "map_url": "https://www.google.com/maps/search/?api=1&query=22.3164,87.3106",
            "details": "Parallel Keynote, Technical, and Contributed Sessions across Days 1 to 4.",
            "official_contact": "03222-282918",
            "linked_volunteer_groups": ["Head of Technical Sessions", "Session (Keynote + Paper) (Maitreyi)"],
        },
        {
            "item_id": "V005",
            "category": "Venue Hall",
            "title": "V3 Hall & V4 Hall",
            "location_or_code": "V3 / V4",
            "coordinates": "22.3164, 87.3106",
            "map_url": "https://www.google.com/maps/search/?api=1&query=22.3164,87.3106",
            "details": "Parallel Technical and Contributed Sessions across Days 2 to 4.",
            "official_contact": "03222-282918",
            "linked_volunteer_groups": [
                "Head of Technical Sessions",
                "Session (Keynote + Paper) (V3)",
                "Session (Keynote + Paper) (V4)",
            ],
        },
        {
            "item_id": "V006",
            "category": "Student Accommodation",
            "title": "IIT Kharagpur Student Hostels (RK Hall & SN/IG Hall)",
            "location_or_code": "RK Hall (Male) | SN/IG Hall (Female)",
            "coordinates": "22.318354, 87.307487",
            "map_url": "",
            "details": "On-campus hostel accommodation arranged on payment basis for registered student participants.",
            "official_contact": "orgsecymech@mech.iitkgp.ac.in",
            "linked_volunteer_groups": [
                "Male Participant Accommodation",
                "Female Participants Accommodation",
            ],
        },
        {
            "item_id": "V007",
            "category": "Partner Hotel",
            "title": "Hotel Greenland Towers (Kharagpur)",
            "location_or_code": "Rupnarayanpur Industrial Area, Kharagpur - 721301",
            "coordinates": "22.342222, 87.316778",
            "map_url": "https://www.google.com/maps/search/?api=1&query=22.342222,87.316778",
            "details": (
                "Special M3PM 2026 tariffs (incl. 5% GST): Royal Deluxe Rs. 3,192 (with breakfast) / Rs. 2,993 (without); "
                "Executive Rs. 4,032 / Rs. 3,780; Four Bed Rs. 4,368 / Rs. 4,095; Executive Suite Rs. 6,720 / Rs. 6,300. "
                "Check-in 01:00 PM | Check-out 11:00 AM."
            ),
            "official_contact": "Phone: +91-9679078882 / 8371894462 / (03222) 291573 | Email: hotelgreenlandtowers@gmail.com",
            "linked_volunteer_groups": ["Guest Hospitality", "Male Participant Accommodation", "Female Participants Accommodation"],
        },
        {
            "item_id": "V008",
            "category": "Partner Hotel",
            "title": "Wonder Country Club & Resort (Kharagpur)",
            "location_or_code": "Rusinda, Near Chowrangee, Kharagpur - 721305",
            "coordinates": "",
            "map_url": "https://www.google.com/maps/search/?api=1&query=Wonder+Country+Club+%26+Resort,+Kharagpur",
            "details": (
                "Special M3PM 2026 corporate rates (+5% GST): Double Deluxe EP Rs. 3,200 / CP Rs. 3,500-3,800; "
                "Super Deluxe EP Rs. 3,600 / CP Rs. 3,800-4,000; Executive EP Rs. 3,800 / CP Rs. 4,000-4,200; "
                "Luxury Suite EP Rs. 5,600 / CP Rs. 5,999-6,199. Mention M3PM2026 in booking email. Check-in 12:00 PM | Check-out 10:00 AM."
            ),
            "official_contact": "Mrinal Atta (Front Office Manager): +91 7363002061 / 6296902099 | reservation@wondercountryclubandresort.com",
            "linked_volunteer_groups": ["Guest Hospitality", "Male Participant Accommodation", "Female Participants Accommodation"],
        },
    ]


def write_master_workbook(
    people: list[dict[str, Any]],
    schedule: list[dict[str, Any]],
    groups: list[dict[str, Any]],
    venues: list[dict[str, Any]],
    config_rows: list[tuple[str, str]],
) -> Path:
    MASTER_DIR.mkdir(parents=True, exist_ok=True)
    wb = openpyxl.Workbook()
    header_fill = PatternFill(start_color="0F2942", end_color="0F2942", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True, size=10)
    wrap_align = Alignment(vertical="top", wrap_text=True)

    def add_sheet(title: str, headers: list[str], rows: list[list[Any]], widths: list[int]) -> openpyxl.worksheet.worksheet.Worksheet:
        ws = wb.active if wb.active.title == "Sheet" else wb.create_sheet(title=title)
        ws.title = title
        ws.append(headers)
        for col_idx in range(1, len(headers) + 1):
            cell = ws.cell(row=1, column=col_idx)
            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = Alignment(vertical="center", wrap_text=True)
        for r in rows:
            ws.append(r)
        for row in ws.iter_rows(min_row=2):
            for cell in row:
                cell.alignment = wrap_align
        for idx, w in enumerate(widths, start=1):
            ws.column_dimensions[get_column_letter(idx)].width = w
        ws.freeze_panes = "A2"
        return ws

    add_sheet(
        "People",
        [
            "person_id", "name", "primary_category", "all_categories", "roles", "groups",
            "department_or_affiliation", "institute", "phone", "whatsapp", "email",
            "roll_id", "photo_url", "linkedin_url", "scholar_url", "paper_id",
            "registration_status", "public_notes", "ops_notes", "source",
        ],
        [
            [
                p["person_id"], p["name"], p["primary_category"],
                " | ".join(p["all_categories"]), " | ".join(p["roles"]),
                " | ".join(p["groups"]), p["department_or_affiliation"], p["institute"],
                p["phone"], p["whatsapp"], p["email"], p["roll_id"],
                p["photo_url"], p["linkedin_url"], p["scholar_url"], p["paper_id"],
                p.get("registration_status", ""), p["public_notes"], p["ops_notes"], p["source"],
            ]
            for p in people
        ],
        [10, 26, 20, 26, 36, 36, 32, 28, 14, 15, 30, 14, 24, 30, 30, 18, 18, 24, 30, 24],
    )

    add_sheet(
        "Attendees",
        [
            "name", "paper_id", "paper_title", "presentation_type", "registration_status",
            "department_or_affiliation", "institute", "phone", "email",
            "linkedin_url", "scholar_url", "photo_url", "public_notes", "ops_notes",
        ],
        [],
        [26, 18, 42, 20, 18, 30, 28, 15, 28, 30, 30, 30, 28, 28],
    )

    add_sheet(
        "Schedule",
        [
            "slot_id", "day_key", "day_label", "date", "start_time", "end_time",
            "format", "session_title", "tracks_summary", "paper_ids",
            "venue_code", "venue_full", "linked_speakers", "linked_volunteer_groups",
            "public_notes", "ops_notes",
        ],
        [
            [
                s["slot_id"], s["day_key"], s["day_label"], s["date"],
                s["start_time"], s["end_time"], s["format"], s["session_title"],
                s["tracks_summary"], ", ".join(s["paper_ids"]), s["venue_code"],
                s["venue_full"], " | ".join(s["linked_speakers"]),
                " | ".join(s["linked_volunteer_groups"]), s["public_notes"], s["ops_notes"],
            ]
            for s in schedule
        ],
        [10, 10, 10, 24, 12, 12, 22, 36, 56, 36, 18, 34, 26, 40, 28, 32],
    )

    add_sheet(
        "Volunteer_Groups",
        [
            "group_id", "group_name", "zone_or_venue", "main_volunteers",
            "co_volunteers", "filled_count", "open_slots", "reporting_time",
            "responsibilities", "ops_notes",
        ],
        [
            [
                g["group_id"], g["group_name"], g["zone_or_venue"],
                " | ".join(g["main_volunteers"]), " | ".join(g["co_volunteers"]),
                g["filled_count"], g["open_slots"], g["reporting_time"],
                g["responsibilities"], g["ops_notes"],
            ]
            for g in groups
        ],
        [24, 34, 28, 34, 38, 12, 12, 24, 46, 36],
    )

    add_sheet(
        "Venues_Info",
        [
            "item_id", "category", "title", "location_or_code", "coordinates",
            "map_url", "details", "official_contact", "linked_volunteer_groups",
        ],
        [
            [
                v["item_id"], v["category"], v["title"], v["location_or_code"],
                v.get("coordinates", ""), v.get("map_url", ""),
                v["details"], v["official_contact"], " | ".join(v["linked_volunteer_groups"]),
            ]
            for v in venues
        ],
        [10, 22, 36, 30, 22, 42, 56, 40, 38],
    )

    ws_mirror = wb.create_sheet(title="Volunteer_Live_Mirror")
    ws_mirror["A1"] = (
        "Live IMPORTRANGE mirror of the external Volunteer Google Sheet. "
        "In Google Sheets, click cell A2 and click 'Allow access' once to activate live sync."
    )
    ws_mirror["A1"].font = Font(bold=True, color="0F2942")
    ws_mirror["A2"] = VOLUNTEER_IMPORTRANGE_FORMULA
    ws_mirror.column_dimensions["A"].width = 95

    add_sheet(
        "Roles_Responsibilities",
        [
            "person_name", "group_name", "day_or_phase", "responsibility", "notes",
        ],
        [],
        [26, 34, 18, 56, 32],
    )

    add_sheet(
        "Broadcasts",
        [
            "broadcast_id", "timestamp_utc", "audience", "title", "message",
            "sender_email", "active",
        ],
        [],
        [18, 24, 14, 34, 58, 30, 10],
    )

    add_sheet("Config", ["key", "value"], [[k, v] for k, v in config_rows], [28, 65])

    out_path = MASTER_DIR / "M3PM_2026_Master_Database.xlsx"
    wb.save(out_path)
    return out_path


def download_and_crop_avatars(people: list[dict[str, Any]]) -> int:
    AVATARS_DIR.mkdir(parents=True, exist_ok=True)
    saved = 0
    for p in people:
        raw_url = p.get("raw_photo_url", "")
        if not raw_url:
            continue
        try:
            resp = requests.get(raw_url, timeout=20)
            resp.raise_for_status()
            img = Image.open(io.BytesIO(resp.content))
            img = ImageOps.exif_transpose(img)
            if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
                rgba = img.convert("RGBA")
                bg = Image.new("RGB", rgba.size, (248, 250, 252))
                bg.paste(rgba, mask=rgba.split()[3])
                img = bg
            else:
                img = img.convert("RGB")

            w, h = img.size
            side = min(w, h)
            left = max(0, (w - side) // 2)
            # Top-weighted vertical crop (~15% offset) keeps faces centered in portraits
            top = max(0, min(h - side, int((h - side) * 0.15)))
            cropped = img.crop((left, top, left + side, top + side))
            resized = cropped.resize((160, 160), Image.Resampling.LANCZOS)
            out_file = AVATARS_DIR / f"{p['person_id']}.jpg"
            resized.save(out_file, format="JPEG", quality=84, optimize=True)
            p["photo_url"] = f"./avatars/{p['person_id']}.jpg"
            saved += 1
        except Exception as exc:
            print(f"Warning: could not fetch avatar for {p['name']} ({raw_url}): {exc}")
    return saved


def assert_no_privacy_leaks(serialized: str, filename: str, raw_phones: set[str], raw_emails: set[str]) -> None:
    serialized_lower = serialized.lower()
    for ph in raw_phones:
        assert ph not in serialized, f"PRIVACY LEAK: phone {ph} found in {filename}"
    for em in raw_emails:
        assert em not in serialized_lower, f"PRIVACY LEAK: personal email {em} found in {filename}"


def write_public_snapshot(
    people: list[dict[str, Any]],
    schedule: list[dict[str, Any]],
    groups: list[dict[str, Any]],
    venues: list[dict[str, Any]],
    generated_at: str,
    raw_phones: set[str],
    raw_emails: set[str],
) -> Path:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    public_people = [
        {
            "person_id": p["person_id"],
            "name": p["name"],
            "primary_category": p["primary_category"],
            "all_categories": p["all_categories"],
            "roles": p["roles"],
            "groups": p["groups"],
            "department_or_affiliation": p["department_or_affiliation"],
            "institute": p["institute"],
            "photo_url": p["photo_url"],
            "linkedin_url": p["linkedin_url"],
            "scholar_url": p["scholar_url"],
            "paper_id": p["paper_id"],
            "registration_status": p.get("registration_status", ""),
            "public_notes": p["public_notes"],
        }
        for p in people
    ]
    public_schedule = [
        {k: v for k, v in s.items() if k != "ops_notes"} for s in schedule
    ]
    public_groups = [
        {k: v for k, v in g.items() if k not in {"ops_notes", "open_slots"}}
        for g in groups
    ]

    payload = {
        "mode": "public",
        "generated_at": generated_at,
        "conference": {
            "name": "M3PM 2026",
            "full_title": "Platinum Jubilee International Conference on Multiphysics, Multifunctional and Multiscale Phenomena in Mechanics",
            "dates": "17-20 December 2026",
            "venue": "IIT Kharagpur, West Bengal - 721302",
            "official_phone": "03222-282918",
            "official_email": "orgsecymech@mech.iitkgp.ac.in",
            "website": "https://mmmpm2026.in",
        },
        "people": public_people,
        "schedule": public_schedule,
        "volunteer_groups": public_groups,
        "venues_info": venues,
        "broadcasts": [],
        "roles_responsibilities": [],
    }

    serialized = json.dumps(payload, indent=2, ensure_ascii=False)
    assert_no_privacy_leaks(serialized, "public_snapshot.json", raw_phones, raw_emails)

    out_path = DATA_DIR / "public_snapshot.json"
    out_path.write_text(serialized, encoding="utf-8")
    return out_path


def write_profiles_enrichment(
    people: list[dict[str, Any]],
    raw_phones: set[str],
    raw_emails: set[str],
) -> Path:
    from collections import Counter
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    name_counts = Counter(canonical_name_key(p["name"]) for p in people)
    enrichment: dict[str, dict[str, str]] = {}
    for p in people:
        entry = {}
        if p.get("photo_url"):
            entry["photo_url"] = p["photo_url"]
        if p.get("linkedin_url"):
            entry["linkedin_url"] = p["linkedin_url"]
        if p.get("scholar_url"):
            entry["scholar_url"] = p["scholar_url"]
        if entry:
            ckey = canonical_name_key(p["name"])
            if name_counts[ckey] == 1:
                enrichment[ckey] = entry
            else:
                dept = clean_space(p.get("department_or_affiliation", "")).lower()
                if dept:
                    enrichment[f"{ckey}::{dept}"] = entry

    serialized = json.dumps(enrichment, indent=2, ensure_ascii=False)
    assert_no_privacy_leaks(serialized, "profiles_enrichment.json", raw_phones, raw_emails)

    out_path = DATA_DIR / "profiles_enrichment.json"
    out_path.write_text(serialized, encoding="utf-8")
    return out_path


def merge_verified_profiles(people: list[dict[str, Any]]) -> None:
    verified_path = ROOT / "scripts" / "verified_profiles.json"
    if not verified_path.exists():
        return
    verified = json.loads(verified_path.read_text(encoding="utf-8"))
    for p in people:
        v = verified.get(p["person_id"], {})
        if v.get("linkedin_url") and not p.get("linkedin_url"):
            p["linkedin_url"] = v["linkedin_url"]
        if v.get("scholar_url") and not p.get("scholar_url"):
            p["scholar_url"] = v["scholar_url"]
        if v.get("photo_url") and not p.get("raw_photo_url"):
            p["raw_photo_url"] = v["photo_url"]
        elif (AVATARS_DIR / f"{p['person_id']}.jpg").exists() and not p.get("photo_url"):
            p["photo_url"] = f"./avatars/{p['person_id']}.jpg"


def generate_pwa_icons() -> None:
    ICONS_DIR.mkdir(parents=True, exist_ok=True)
    for size in (192, 512):
        img = Image.new("RGBA", (size, size), (15, 41, 66, 255))
        draw = ImageDraw.Draw(img)
        pad = int(size * 0.08)
        draw.rounded_rectangle(
            [pad, pad, size - pad, size - pad],
            radius=int(size * 0.16),
            outline=(245, 158, 11, 255),
            width=max(4, size // 42),
        )
        font_big = ImageFont.load_default(size=int(size * 0.24))
        font_sub = ImageFont.load_default(size=int(size * 0.13))
        b1 = draw.textbbox((0, 0), "M3PM", font=font_big)
        w1, h1 = b1[2] - b1[0], b1[3] - b1[1]
        draw.text(((size - w1) / 2, size * 0.31), "M3PM", fill=(255, 255, 255, 255), font=font_big)
        b2 = draw.textbbox((0, 0), "2026", font=font_sub)
        w2 = b2[2] - b2[0]
        draw.text(((size - w2) / 2, size * 0.60), "2026", fill=(245, 158, 11, 255), font=font_sub)
        img.save(ICONS_DIR / f"icon-{size}.png")


def main() -> None:
    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    registry = PeopleRegistry()
    parse_speakers_and_committees(registry)
    groups, raw_phones, raw_emails = parse_volunteers(registry)
    people = registry.export()
    merge_verified_profiles(people)
    avatars_count = download_and_crop_avatars(people)
    schedule = parse_schedule()
    venues = build_venues_info()

    config_rows = [
        ("conference_name", "M3PM 2026"),
        ("dates", "17-20 December 2026"),
        ("venue", "IIT Kharagpur, West Bengal - 721302"),
        ("official_phone", "03222-282918"),
        ("official_email", "orgsecymech@mech.iitkgp.ac.in"),
        ("website", "https://mmmpm2026.in"),
        ("volunteer_sheet_id", VOLUNTEER_SHEET_ID),
        ("last_python_build", generated_at),
    ]

    xlsx_path = write_master_workbook(people, schedule, groups, venues, config_rows)
    json_path = write_public_snapshot(
        people, schedule, groups, venues, generated_at, raw_phones, raw_emails
    )
    enrich_path = write_profiles_enrichment(people, raw_phones, raw_emails)
    generate_pwa_icons()

    cat_counts: dict[str, int] = defaultdict(int)
    for p in people:
        for c in p["all_categories"]:
            cat_counts[c] += 1
    unique_papers = {pid for s in schedule for pid in s["paper_ids"]}
    total_open_slots = sum(g["open_slots"] for g in groups)

    print("Build completed successfully.")
    print(f"Master workbook: {xlsx_path}")
    print(f"Public snapshot: {json_path}")
    print(f"Profiles enrichment: {enrich_path}")
    print(f"Downloaded & cropped portraits: {avatars_count}")
    print(f"Total unique people: {len(people)}")
    print(f"Category appearances: {dict(sorted(cat_counts.items()))}")
    print(f"Total schedule slots: {len(schedule)}")
    print(f"Unique CONF-2026 paper IDs: {len(unique_papers)}")
    print(f"Volunteer groups: {len(groups)} | Open slots: {total_open_slots}")
    print(f"Venues & info items: {len(venues)}")
    print(f"Privacy check passed: 0 of {len(raw_phones)} phones and 0 of {len(raw_emails)} emails in public_snapshot.json")


if __name__ == "__main__":
    main()
