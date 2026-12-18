"""
server.py — Sawasdee Today bot.

    POST /webhook            LINE OA: follow / any text -> today's card with buttons
                             ("วิธีใช้" -> how-to, "สีวันนี้" -> day colors)
    GET  /liff               the editor page (opens inside LINE or a normal browser)
    GET  /api/today          today's day name, color, greeting, blessings + templates
    GET  /api/pool           list my photos
    POST /api/pool           add a photo (field "file", JPEG)
    DELETE /api/pool/<name>  remove a photo
    POST /api/render         save the finished image (field "file", JPEG) -> public URL
    GET  /api/templates      my own templates
    PUT  /api/templates      replace my own templates  {"templates": [...]}
    POST /api/log            the editor reports share results / errors (printed)

All /api routes need  Authorization: Bearer <LIFF access token>.

Run:  python server.py   ->  http://localhost:5002
"""

import json
import os
import re
from functools import wraps

from dotenv import load_dotenv
from flask import Flask, abort, g, jsonify, request, send_from_directory
from linebot.v3 import WebhookHandler
from linebot.v3.exceptions import InvalidSignatureError
from linebot.v3.messaging import (
    ApiClient, Configuration, FlexContainer, FlexMessage, MessagingApi,
    ReplyMessageRequest, TextMessage,
)
from linebot.v3.webhooks import FollowEvent, MessageEvent, TextMessageContent

import auth
import days
import storage

load_dotenv()

HERE = os.path.dirname(os.path.abspath(__file__))
LIFF_DIR = os.path.join(HERE, "liff")
LIFF_ID = os.environ["LIFF_ID"]
LIFF_URL = f"https://liff.line.me/{LIFF_ID}"

with open(os.path.join(HERE, "templates.json"), encoding="utf-8") as f:
    TEMPLATES = json.load(f)

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 6 * 1024 * 1024  # 6 MB per upload

handler = WebhookHandler(os.environ["LINE_CHANNEL_SECRET"])
line_api = MessagingApi(
    ApiClient(Configuration(access_token=os.environ["LINE_CHANNEL_ACCESS_TOKEN"]))
)


# --- LINE webhook ------------------------------------------------

@app.route("/webhook", methods=["POST"])
def webhook():
    signature = request.headers.get("X-Line-Signature", "")
    try:
        handler.handle(request.get_data(as_text=True), signature)
    except InvalidSignatureError:
        abort(400)
    return "OK"


HOW_TO = (
    "📖 วิธีใช้ Sawasdee Today\n\n"
    "1️⃣ กด \"ทำรูปสวัสดี\" (เมนูด้านล่าง)\n"
    "2️⃣ กด \"+ เพิ่มรูป\" ใส่รูปของคุณ\n"
    "3️⃣ แตะช่องบนรูป แล้วแตะรูปที่ต้องการ · ลาก/ซูมได้\n"
    "4️⃣ แก้ข้อความ เลือกแม่แบบ หรือ ➕ สร้างแม่แบบเอง\n"
    "5️⃣ กด 📤 แชร์ เลือกเพื่อน/กลุ่ม หรือ 💾 บันทึกลงเครื่อง\n\n"
    "สีพื้นหลังเปลี่ยนตามสีประจำวันอัตโนมัติ 🌈"
)

COLOR_DOTS = ["🟡 จันทร์", "🩷 อังคาร", "🟢 พุธ", "🟠 พฤหัสบดี", "🔵 ศุกร์", "🟣 เสาร์", "🔴 อาทิตย์"]


def _card_message():
    """Today's card: day color header, short text, big buttons."""
    t = days.today()
    bubble = {
        "type": "bubble",
        "header": {
            "type": "box", "layout": "vertical", "paddingAll": "20px",
            "backgroundColor": t["color"],
            "contents": [
                {"type": "text", "text": "🌼 วันนี้วัน" + t["name"], "size": "sm", "color": t["ink"], "weight": "bold"},
                {"type": "text", "text": t["greeting"], "size": "xxl", "weight": "bold", "color": "#FFFFFF", "wrap": True},
                {"type": "text", "text": t["blessing"], "size": "md", "color": t["ink"], "wrap": True, "margin": "sm"},
            ],
        },
        "body": {
            "type": "box", "layout": "vertical", "spacing": "sm",
            "contents": [
                {"type": "text", "text": "ทำรูปสวัสดีจากรูปของคุณเอง", "weight": "bold", "size": "md", "wrap": True},
                {"type": "text", "text": "เลือกแม่แบบ ใส่รูป แก้ข้อความ แล้วส่งให้เพื่อนได้ทันที", "size": "sm", "color": "#888888", "wrap": True},
            ],
        },
        "footer": {
            "type": "box", "layout": "vertical", "spacing": "sm",
            "contents": [
                {"type": "button", "style": "primary", "color": t["ink"], "height": "md",
                 "action": {"type": "uri", "label": "🌼 ทำรูปสวัสดี", "uri": LIFF_URL}},
                {"type": "button", "style": "secondary", "height": "sm",
                 "action": {"type": "message", "label": "📖 วิธีใช้", "text": "วิธีใช้"}},
            ],
        },
    }
    return FlexMessage(alt_text=f"🌼 {t['greeting']} — กดเพื่อทำรูปสวัสดี", contents=FlexContainer.from_dict(bubble))


def _color_message():
    t = days.today()
    return TextMessage(text=f"🎨 วันนี้วัน{t['name']}\n\nสีประจำวัน:\n" + "\n".join(COLOR_DOTS))


@handler.add(FollowEvent)
def on_follow(event):
    _reply(event.reply_token, _card_message())


@handler.add(MessageEvent, message=TextMessageContent)
def on_text(event):
    text = event.message.text.strip()
    if text == "วิธีใช้":
        return _reply(event.reply_token, TextMessage(text=HOW_TO), _card_message())
    if text == "สีวันนี้":
        return _reply(event.reply_token, _color_message(), _card_message())
    _reply(event.reply_token, _card_message())


def _reply(token, *messages):
    line_api.reply_message(ReplyMessageRequest(reply_token=token, messages=list(messages)))


# --- Editor page -------------------------------------------------

@app.route("/liff")
@app.route("/liff/")
def liff_page():
    with open(os.path.join(LIFF_DIR, "index.html"), encoding="utf-8") as f:
        return f.read().replace("{{LIFF_ID}}", LIFF_ID)


@app.route("/liff/<path:filename>")
def liff_static(filename):
    return send_from_directory(LIFF_DIR, filename)


# --- API ---------------------------------------------------------

def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        token = request.headers.get("Authorization", "").removeprefix("Bearer ").strip()
        user_id = auth.user_id_from_token(token)
        if not user_id:
            return jsonify(error="not logged in"), 401
        g.user_id = user_id
        return fn(*args, **kwargs)
    return wrapper


def _uploaded_jpeg():
    """Return the bytes of the uploaded JPEG, or None if missing / not a JPEG."""
    file = request.files.get("file")
    if not file:
        return None
    data = file.read()
    return data if data[:3] == b"\xff\xd8\xff" else None


@app.get("/api/today")
def api_today():
    return jsonify(today=days.today(), templates=TEMPLATES)


@app.get("/api/pool")
@login_required
def api_pool_list():
    return jsonify(pool=storage.list_pool(g.user_id))


@app.post("/api/pool")
@login_required
def api_pool_add():
    data = _uploaded_jpeg()
    if not data:
        return jsonify(error="send a JPEG in field 'file'"), 400
    if len(storage.list_pool(g.user_id)) >= storage.MAX_POOL:
        return jsonify(error=f"max {storage.MAX_POOL} photos"), 400
    return jsonify(storage.add_to_pool(g.user_id, data))


@app.delete("/api/pool/<name>")
@login_required
def api_pool_delete(name):
    if not re.fullmatch(r"[0-9a-f]{32}\.jpg", name):
        return jsonify(error="bad name"), 400
    storage.delete_from_pool(g.user_id, name)
    return jsonify(ok=True)


@app.post("/api/render")
@login_required
def api_render():
    data = _uploaded_jpeg()
    if not data:
        return jsonify(error="send a JPEG in field 'file'"), 400
    return jsonify(url=storage.save_output(g.user_id, data))


@app.post("/api/log")
@login_required
def api_log():
    """The editor reports what happened on the phone (share path, errors)."""
    text = str((request.get_json(silent=True) or {}).get("text", ""))[:500].replace("\n", " ")
    print(f"[phone {g.user_id[:8]}] {text}", flush=True)
    return jsonify(ok=True)


# --- Custom templates -------------------------------------------

MAX_TEMPLATES = 10
MAX_SLOTS = 8
SIZE = 1080


def _num(v, lo, hi):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and lo <= v <= hi


def _clean_text_pos(pos):
    if not isinstance(pos, dict):
        return None
    if not (_num(pos.get("x"), 0, SIZE) and _num(pos.get("y"), 0, SIZE) and _num(pos.get("size"), 20, 200)):
        return None
    return {"x": round(pos["x"]), "y": round(pos["y"]), "size": round(pos["size"])}


def _clean_template(t):
    """Return a safe copy of one template (only known keys), or None if invalid."""
    if not isinstance(t, dict):
        return None
    tid, name, slots = t.get("id"), t.get("name"), t.get("slots")
    if not (isinstance(tid, str) and re.fullmatch(r"c[0-9a-z]{1,20}", tid)):
        return None
    if not (isinstance(name, str) and 1 <= len(name.strip()) <= 20):
        return None
    if not (isinstance(slots, list) and 1 <= len(slots) <= MAX_SLOTS):
        return None
    clean_slots = []
    for s in slots:
        if not (isinstance(s, dict) and s.get("shape") in ("rect", "circle")):
            return None
        x, y, w, h = (s.get(k) for k in ("x", "y", "w", "h"))
        if not (_num(x, 0, SIZE) and _num(y, 0, SIZE) and _num(w, 40, SIZE) and _num(h, 40, SIZE)):
            return None
        if x + w > SIZE or y + h > SIZE:
            return None
        clean_slots.append({"x": round(x), "y": round(y), "w": round(w), "h": round(h), "shape": s["shape"]})
    title, blessing = _clean_text_pos(t.get("title")), _clean_text_pos(t.get("blessing"))
    if not (title and blessing):
        return None
    return {"id": tid, "name": name.strip(), "size": SIZE, "slots": clean_slots,
            "title": title, "blessing": blessing}


@app.get("/api/templates")
@login_required
def api_templates_get():
    return jsonify(templates=storage.load_templates(g.user_id))


@app.put("/api/templates")
@login_required
def api_templates_put():
    data = (request.get_json(silent=True) or {}).get("templates")
    if not isinstance(data, list) or len(data) > MAX_TEMPLATES:
        return jsonify(error=f"max {MAX_TEMPLATES} templates"), 400
    clean = [_clean_template(t) for t in data]
    if None in clean or len({t["id"] for t in clean}) != len(clean):
        return jsonify(error="bad template"), 400
    storage.save_templates(g.user_id, clean)
    return jsonify(templates=clean)


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5002)), debug=True)
