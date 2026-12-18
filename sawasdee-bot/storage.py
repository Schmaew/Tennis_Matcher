"""
storage.py — Supabase Storage helpers.

Layout inside the bucket:
    pool/<lineUserId>/<random>.jpg   the user's own photos
    out/<lineUserId>/<random>.jpg    finished images (sent via LINE)
    templates/<lineUserId>.json      the user's own templates (one list)
"""

import json
import os
import uuid
from dotenv import load_dotenv
from supabase import create_client

load_dotenv()

_sb = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_KEY"])
_bucket = _sb.storage.from_(os.environ.get("SUPABASE_BUCKET", "sawasdee"))

MAX_POOL = 30


def _public_url(path):
    return _bucket.get_public_url(path).rstrip("?")


def list_pool(user_id):
    """Return [{name, url}] for the user's pool, newest first."""
    items = _bucket.list(f"pool/{user_id}", {"sortBy": {"column": "created_at", "order": "desc"}})
    return [
        {"name": it["name"], "url": _public_url(f"pool/{user_id}/{it['name']}")}
        for it in items
        if it["name"].endswith(".jpg")
    ]


def _save(path, data):
    _bucket.upload(path, data, {"content-type": "image/jpeg"})
    return _public_url(path)


def add_to_pool(user_id, data):
    name = f"{uuid.uuid4().hex}.jpg"
    return {"name": name, "url": _save(f"pool/{user_id}/{name}", data)}


def delete_from_pool(user_id, name):
    _bucket.remove([f"pool/{user_id}/{name}"])


def save_output(user_id, data):
    return _save(f"out/{user_id}/{uuid.uuid4().hex}.jpg", data)


def load_templates(user_id):
    """Return the user's saved templates ([] if they have none yet)."""
    name = f"{user_id}.json"
    found = _bucket.list("templates", {"search": name})
    if not any(it["name"] == name for it in found):
        return []
    return json.loads(_bucket.download(f"templates/{name}"))


def save_templates(user_id, templates):
    data = json.dumps(templates, ensure_ascii=False).encode("utf-8")
    _bucket.upload(f"templates/{user_id}.json", data,
                   {"content-type": "application/json", "upsert": "true"})
