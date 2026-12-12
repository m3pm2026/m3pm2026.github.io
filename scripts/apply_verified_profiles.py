from __future__ import annotations

import io
import json
import re
from collections import Counter
from pathlib import Path
from typing import Any

import requests
from PIL import Image, ImageOps, ImageStat

ROOT = Path(__file__).resolve().parent.parent
DOCS_DIR = ROOT / "docs"
AVATARS_DIR = DOCS_DIR / "avatars"
SNAPSHOT_PATH = DOCS_DIR / "data" / "public_snapshot.json"
ENRICH_PATH = DOCS_DIR / "data" / "profiles_enrichment.json"
VERIFIED_PATH = ROOT / "scripts" / "verified_profiles.json"

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
    )
}


def canonical_name_key(name: str) -> str:
    s = re.sub(r"\s+", " ", str(name or "").lower()).strip()
    s = re.sub(r"^(prof\.?|dr\.?|shri\.?|mr\.?|ms\.?|mrs\.?)\s+", "", s)
    s = re.sub(r"\.", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def normalize_scholar_url(url: str) -> tuple[str, str]:
    u = str(url or "").strip()
    if not u:
        return "", ""
    m = re.search(r"[?&]user=([A-Za-z0-9_-]+)", u)
    if not m:
        return "", ""
    uid = m.group(1)
    return f"https://scholar.google.com/citations?user={uid}", uid


def normalize_linkedin_url(url: str) -> str:
    u = str(url or "").strip()
    if not u:
        return ""
    m = re.search(r"linkedin\.com/in/([A-Za-z0-9_-]+)", u, re.I)
    if not m:
        return u
    return f"https://www.linkedin.com/in/{m.group(1)}/"


def is_valid_portrait(img: Image.Image) -> bool:
    w, h = img.size
    if w < 48 or h < 48:
        return False
    rgb = img.convert("RGB")
    stat = ImageStat.Stat(rgb)
    # Reject nearly solid blank/placeholder images
    if max(stat.stddev) < 8.0:
        return False
    return True


def fetch_and_crop_avatar(person_id: str, candidate_urls: list[str]) -> str:
    AVATARS_DIR.mkdir(parents=True, exist_ok=True)
    for raw_url in candidate_urls:
        url = str(raw_url or "").strip()
        if not url or "avatar_scholar" in url.lower():
            continue
        try:
            resp = requests.get(url, headers=HEADERS, timeout=15, allow_redirects=True)
            if resp.status_code != 200:
                continue
            if "avatar_scholar" in resp.url.lower():
                continue
            ctype = resp.headers.get("content-type", "").lower()
            if ctype and "image" not in ctype and "octet-stream" not in ctype:
                continue
            img = Image.open(io.BytesIO(resp.content))
            img = ImageOps.exif_transpose(img)
            if not is_valid_portrait(img):
                continue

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
            top = max(0, min(h - side, int((h - side) * 0.15)))
            cropped = img.crop((left, top, left + side, top + side))
            resized = cropped.resize((160, 160), Image.Resampling.LANCZOS)
            out_file = AVATARS_DIR / f"{person_id}.jpg"
            resized.save(out_file, format="JPEG", quality=84, optimize=True)
            return f"./avatars/{person_id}.jpg"
        except Exception:
            continue
    return ""


def main() -> None:
    snap: dict[str, Any] = json.loads(SNAPSHOT_PATH.read_text(encoding="utf-8"))
    verified: dict[str, dict[str, str]] = json.loads(VERIFIED_PATH.read_text(encoding="utf-8"))

    name_counts = Counter(canonical_name_key(p["name"]) for p in snap["people"])
    downloaded_new = 0
    scholar_count = 0
    linkedin_count = 0
    total_photos = 0

    enrichment: dict[str, dict[str, str]] = {}

    for p in snap["people"]:
        pid = p["person_id"]
        key = canonical_name_key(p["name"])
        dept = re.sub(r"\s+", " ", str(p.get("department_or_affiliation", "")).lower()).strip()
        v = {**verified.get(pid, {}), **verified.get(key, {}),
             **verified.get(f"{key}::{dept}", {})}
        li_url = normalize_linkedin_url(v.get("linkedin_url") or p.get("linkedin_url", ""))
        gs_url, scholar_uid = normalize_scholar_url(v.get("scholar_url") or p.get("scholar_url", ""))

        if li_url:
            p["linkedin_url"] = li_url
            linkedin_count += 1
        if gs_url:
            p["scholar_url"] = gs_url
            scholar_count += 1

        existing_local = AVATARS_DIR / f"{pid}.jpg"
        if existing_local.exists() and existing_local.stat().st_size > 0:
            p["photo_url"] = f"./avatars/{pid}.jpg"
        else:
            candidates = []
            if v.get("photo_url"):
                candidates.append(v["photo_url"])
            if scholar_uid:
                candidates.append(f"https://scholar.googleusercontent.com/citations?view_op=medium_photo&user={scholar_uid}")
            local_rel = fetch_and_crop_avatar(pid, candidates)
            if local_rel:
                p["photo_url"] = local_rel
                downloaded_new += 1
                print(f"Downloaded portrait: {pid} ({p['name']})")

        if p.get("photo_url"):
            total_photos += 1

        entry: dict[str, str] = {}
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
                dept = re.sub(r"\s+", " ", str(p.get("department_or_affiliation", "")).lower()).strip()
                if dept:
                    enrichment[f"{ckey}::{dept}"] = entry

    SNAPSHOT_PATH.write_text(json.dumps(snap, indent=2, ensure_ascii=False), encoding="utf-8")
    ENRICH_PATH.write_text(json.dumps(enrichment, indent=2, ensure_ascii=False), encoding="utf-8")

    vol_photos = sum(
        1 for p in snap["people"]
        if any("Volunteer" in c for c in p.get("all_categories", [])) and p.get("photo_url")
    )
    print(f"Total people: {len(snap['people'])}")
    print(f"New portraits downloaded: {downloaded_new} | Total with portrait: {total_photos} (Volunteers with photo: {vol_photos}/39)")
    print(f"Verified Google Scholar URLs: {scholar_count} | Verified LinkedIn URLs: {linkedin_count}")


if __name__ == "__main__":
    main()
