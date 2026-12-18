# Sawasdee Today bot 🌼

A LINE OA bot that turns the user's own photos into a "สวัสดีวัน…" image.
The background matches today's Thai day color, and the user sends the image
to their friends from their own LINE account.

- Chat the OA (any message) → it replies with the editor link.
- The editor (LIFF page) opens inside LINE, or in a normal browser after LINE login:
  add photos → auto layout → 🔀 shuffle / tap a photo to change it / drag / pinch-zoom / switch template
  → ✅ send → LINE's friend/group picker.
- Sending uses `shareTargetPicker`, so it **does not use the OA's message quota**.

> ⚠️ This uses the **same OA as the tennis bot**. While the webhook points here, the tennis bot
> doesn't answer chat. To switch back, point the webhook URL back at `lineofficial-v2`.

## Setup

### 1. Supabase (same project as the tennis bot)
SQL Editor → run `migrations/storage.sql` (creates a public `sawasdee` bucket).

### 2. LINE console (developers.line.biz)
1. Under the **same provider** as the OA: **Create a new channel → LINE Login**.
2. In that LINE Login channel → **LIFF** tab → **Add**:
   - Size: **Full**
   - Endpoint URL: `https://<your-ngrok>.ngrok-free.app/liff`
   - Scopes: `profile`, `chat_message.write`
   - **Share target picker: ON**
   - Copy the **LIFF ID**.
3. Note the LINE Login channel's **Channel ID** (Basic settings).
4. Publish the LINE Login channel (status "Developing" → "Published"), otherwise only admins/testers can log in.
5. The OA's Messaging API tab → Webhook URL: `https://<your-ngrok>.ngrok-free.app/webhook` → Verify → Use webhook ON.
6. Optional: rename the OA / change its picture and greeting message in LINE Official Account Manager.

### 3. Run
```bash
cd sawasdee-bot
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env      # fill it in (LINE OA keys = same as lineofficial-v2/.env)
python server.py          # http://localhost:5002
ngrok http 5002           # in another terminal
```
Then message the OA from your phone and open the link.

### 4. Bottom menu (once, and again after changing `richmenu/menu.html`)
```bash
python setup_richmenu.py   # draws richmenu/menu.html with Chrome, uploads it, sets it as the OA's default menu
```

## Files
| File | What it does |
|---|---|
| `server.py` | Webhook + editor page + `/api/*` |
| `auth.py` | LIFF access token → LINE user id (checks it was issued to our LINE Login channel) |
| `storage.py` | Supabase Storage: `pool/<userId>/…` (photos), `out/<userId>/…` (finished images) |
| `days.py` | Bangkok weekday → Thai name, color, greeting, blessings |
| `templates.json` | Layouts: canvas size, photo slots (x, y, w, h, rect/circle), text positions. Add a new object here to add a template. |
| `liff/` | The editor (`index.html`, `app.js`, `style.css`) — everything is drawn on a `<canvas>` |

## Limits
- 30 photos per user; photos are shrunk to 1280px JPEG in the browser before upload.
- Finished images are kept in `out/` (needed: LINE loads the image from that URL when friends open it).
