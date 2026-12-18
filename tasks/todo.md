# Sawasdee Today bot (สวัสดีวันจันทร์/อังคาร/... images)

## What you asked for
1. The user uploads a **pool of their own images**.
2. The bot **randomly places** images from the pool into a **template** (built-in for now; user-made later).
3. The background is **recolored to today's Thai day color**.
4. The user sees a **preview**: they can **shuffle/swap the images** or **drag them into position**.
5. After they confirm, a **popup lets them pick who to send it to** (their own LINE friends/groups).

## How it works (one sentence each)
- **LINE OA (reused account):** the chat bot. Any message (or adding the OA as a friend) gets a reply with a link that opens the editor.
- **LIFF editor (web page inside LINE):** does steps 1–4 in the browser with `<canvas>`, so dragging and shuffling are instant.
- **Sending (step 5):** `liff.shareTargetPicker()` is LINE's built-in "choose friends/groups" popup. The image is sent **from the user's own account**, so it **does not use the OA's monthly message quota**.
- **Storage:** the user's image pool and the finished images go in **Supabase Storage** (the same Supabase project). LINE image messages need a public HTTPS URL, and Storage provides that.

## Decision (2026-12-11)
Reuse the **same OA** as the tennis bot (no new OA). Its webhook will point at `sawasdee-bot`, so the tennis bot stops answering chat while that is live. Switching back = change the webhook URL back.

## Day colors
อาทิตย์ red · จันทร์ yellow · อังคาร pink · พุธ green · พฤหัส orange · ศุกร์ light blue · เสาร์ purple
(Bangkok time, so the day flips at midnight Thailand time, not at the server's midnight.)

## New folder: `sawasdee-bot/` (tennis code untouched)
| File | What it does |
|---|---|
| `server.py` | Flask: `/webhook` (LINE bot), serves `/liff` (editor page), and `/api/today`, `/api/pool` (list/add/delete), `/api/render` (save the finished image) |
| `storage.py` | Supabase Storage helpers: list/upload/delete pool images, save final image, return a public URL |
| `auth.py` | Checks the LIFF access token with LINE (`/oauth2/v2.1/verify` + profile), so a user can only touch their own pool |
| `days.py` | Bangkok weekday → Thai name, color, greeting text, a few blessings to pick from at random |
| `templates.json` | 3 starter templates: canvas size + image slots (x, y, w, h, shape) + text position |
| `liff/index.html`, `liff/app.js`, `liff/style.css` | Editor: pool manager, preview canvas, shuffle button, drag-to-position, template switcher, Confirm → upload → shareTargetPicker |
| `requirements.txt`, `.env.example`, `README.md` | Setup |
| `migrations/storage.sql` | Creates the Storage bucket (`sawasdee`, public read) |

## Todo
- [x] 1. Scaffold `sawasdee-bot/` (requirements, .env.example, README skeleton)
- [x] 2. `days.py`: Bangkok day → name/color/greeting/blessings
- [x] 3. `templates.json`: 3 starter layouts (1 big photo, 2 photos, 4-photo collage)
- [x] 4. `storage.py` + `migrations/storage.sql`: per-user folders `pool/<userId>/…`, finished images in `out/<userId>/…`
- [x] 5. `auth.py`: verify the LIFF token → LINE user id
- [x] 6. `server.py`: webhook (follow / any text → editor link), API routes, static LIFF files
- [x] 7. LIFF editor: login, load pool, upload/delete images
- [x] 8. LIFF editor: auto-compose (random template + random images + day color + Thai text in a Thai Google Font)
- [x] 9. LIFF editor: shuffle, swap a single slot, drag to reposition/zoom inside a slot, change template
- [x] 10. Confirm → export JPEG → upload → `shareTargetPicker` with an image message
- [x] 11a. Write the README setup steps
- [ ] 11b. **(you)** Test with ngrok on a real phone: needs the LINE console steps + `.env`
- [x] 12. Review section below

## Things you'll need to do in the LINE console (I'll write exact steps in the README)
- Create a **LINE Login channel** under the same provider as the OA and add a **LIFF app** (endpoint `https://<ngrok>/liff`, size Full, scopes `profile` + `chat_message.write`), then turn **shareTargetPicker ON**.
- Rename the OA, change its picture and greeting to "Sawasdee Today" (done in the console, not code).
- Point the OA webhook at the new server.

## Not in this round (to keep it simple; say if you want any of these next)
- **User-made templates** (a template editor). This round ships built-in templates, and the template format is plain JSON, so adding a maker later is easy.
- **Morning reminder push** ("today's image is ready 🌼" at 6am). This one uses the OA's message quota.
- Text editing / stickers on the image.

## Review
**Built:** the new `sawasdee-bot/` folder. No existing files changed (tennis bot, app and database untouched).

- `server.py`: `/webhook` replies to follow / any text with the editor link (`https://liff.line.me/<LIFF_ID>`); `/liff` serves the editor; `/api/today`, `/api/pool` (list/add/delete), `/api/render`.
- Security: every `/api` call checks the LIFF token with LINE and that it belongs to *our* LINE Login channel; users can only touch `pool/<their id>/`; delete only accepts `<32 hex>.jpg` names; uploads must be JPEG and at most 6 MB; 30 photos max.
- Editor: 3 templates (1 photo, 2 photos, 4 photos + center circle), day-color background with light and flower decorations, Thai text in the Mitr font with an outline in a darker shade of the day color. Tap = next photo, drag = pan, pinch / mouse wheel = zoom, 🔀 = new photos + new blessing, template buttons keep the chosen photos.
- Send: canvas → JPEG (1080px, about 200–500 KB) → `out/<id>/…` → `shareTargetPicker` image message. If the picker isn't available, it shows a link to the image to save it.

**Tested (Flask test client, mocked LINE/Supabase):** day names for a full week, page + static files, path traversal blocked, 401 without a token, 400 for a bad signature, JPEG only, bad delete names rejected, 30-photo limit, webhook reply text. `node --check` on `app.js`. Supabase calls checked against installed supabase 2.30.

**Not tested yet:** the real phone flow: canvas look, touch gestures, shareTargetPicker. It needs the LINE console setup in the README.

**Notes / follow-ups:**
- Same OA: while the webhook points here, the tennis bot is silent in chat.
- `out/` images are never deleted. They must stay at least as long as people might open the chat; a cleanup job (e.g. delete after 30 days) could come later.
- Not in this round: user-made templates, the 6am reminder push, text/sticker editing.

---

# Round 2 (2026-12-11): custom templates, text editing, pick photo per spot, Save / Share

## What you asked for
1. Users can **make their own templates**.
2. Users can **edit the text** (greeting and blessing).
3. Users can **choose which photo goes in each spot**.
4. A **big "Save to gallery" button** and a **big "Share to…" button** at the end.
5. Sharing sends **the image itself, never a link**.

## Why you got a link last time
The log shows the image was created fine (`/api/render` 200). The editor shows a link only when `liff.isApiAvailable("shareTargetPicker")` is false. That almost always means **Share target picker is OFF** in the LINE Login channel's LIFF tab. Fix: turn it on (you, in the console) **and** remove the link fallback in code (below).

## How each part works
- **Pick photo per spot:** tap a spot on the preview to select it (colored outline, shown only in the preview and not in the saved image), then tap a photo in "รูปของฉัน" to put it there. Drag and pinch still move and zoom. This replaces "tap = next photo".
- **Edit text:** two text boxes under the preview: หัวข้อ (default `สวัสดีวัน…`) and คำอวยพร (with a 🔀 button for a random one). The preview updates as you type.
- **Custom templates:**
  - A "➕ สร้างแม่แบบ" button starts edit mode from a copy of the current template.
  - In edit mode: + square spot, + circle spot, drag a spot to move it, drag its corner handle to resize, 🗑 deletes the selected spot, and the two texts can be dragged to move them. Give it a name, then 💾 save.
  - Saved templates show up in the template row with ★, with ✏️ edit and 🗑 delete when selected.
  - Stored as one JSON file per user in the existing Supabase bucket (`templates/<userId>.json`), so no new database table is needed.
  - The server checks it: at most 10 templates and 8 spots each, numbers inside the image, shape `rect` or `circle`, name up to 20 characters.
- **Share to… (big button):**
  1. Inside LINE → LINE's friend/group picker sending an **image message** (the photo shows in the chat).
  2. Picker not available → the phone's share sheet with the **image file** (`navigator.share`).
  3. Neither available → show the image full-screen to long-press and save/share. **No link anywhere.**
- **Save to gallery (big button):** shows the finished image full-screen with "กดค้างที่รูป → บันทึกรูปภาพ" (this works in LINE's browser on iPhone and Android). On a computer it downloads the file. Web pages can't write to the gallery directly, so long-press is the reliable way inside LINE.

## Files touched (all inside `sawasdee-bot/`)
| File | Change |
|---|---|
| `storage.py` | + `load_templates(user_id)`, `save_templates(user_id, list)` |
| `server.py` | + `GET /api/templates`, `PUT /api/templates` (with validation) |
| `liff/index.html` | text boxes, template edit toolbar, big Save / Share buttons, full-screen image overlay |
| `liff/style.css` | styles for the above |
| `liff/app.js` | spot selection + pick from pool, text editing, template editor, Save/Share flow |

## Todo
- [x] R1. Spot selection + tap a pool photo to fill the selected spot
- [x] R2. Editable greeting / blessing text boxes
- [x] R3. Big "💾 บันทึกลงเครื่อง" + "📤 แชร์ไปที่…" buttons, full-screen image overlay, remove the link fallback
- [x] R4. Server: `storage.load/save_templates` + `/api/templates` GET/PUT with validation
- [x] R5. Template editor mode (add/move/resize/delete spots, move texts, name, save)
- [x] R6. Custom templates in the template row (★, edit, delete)
- [x] R7a. Test: Flask test client for the API, `node --check`, real Supabase save/load
- [ ] R7b. **(you)** Test on the phone
- [ ] R8. **(you)** Turn ON "Share target picker" in the LIFF tab
- [x] R9. Review section

## Not in this round
Text color/size per template, stickers, sharing templates between users.

## Review (round 2)
**Changed (all in `sawasdee-bot/`):**
- `storage.py`: `load_templates` / `save_templates` keep one JSON file per user at `templates/<userId>.json` in the existing bucket (overwrite = `upsert`).
- `server.py`: `GET/PUT /api/templates` (login required). PUT checks everything and keeps only known keys:
  - id format `c…`, name 1–20 characters;
  - 1–8 spots, `rect` or `circle`, inside the 1080 image;
  - text position and size;
  - at most 10 templates, no duplicate ids.
- `liff/index.html` + `style.css`: photo list right under the preview, text boxes, template row + ✏️/🗑, template edit toolbar, Save/Share bar that stays at the bottom of the screen, full-screen image view.
- `liff/app.js`:
  - tap a spot to select it (blue dashed outline, not in the saved image), then tap a photo to put it there (replaces "tap = next photo");
  - editable title/blessing (🔀 for a random blessing);
  - template editor (add square/circle, move, resize from the corner handle, delete, drag texts, name, save);
  - ★ custom templates with edit/delete;
  - **💾 Save**: on a computer it downloads; on a phone it shows the full-screen image to long-press and save;
  - **📤 Share**: LINE picker with an image message → else the phone share sheet with the image file → else the full-screen image. The old link fallback is gone.
- The image is exported synchronously (`toDataURL`) so the phone's share sheet still counts as "opened by a tap".
- `?v=2` on the CSS/JS links so LINE's browser doesn't use the old cached files.

**Tested:** template API (valid save, 13 invalid cases → 400, 401 without login); real Supabase save → overwrite → load → delete with a test user; `node --check`; live server reloaded without errors and serves the new page through ngrok.

**Not tested yet:** the phone: how it looks, gestures in edit mode, Save/Share in LINE.

**Notes:**
- Template files are in the public bucket, so someone who knows a user's LINE user id could read their layout. That's only spot positions and a name, nothing private.
- Web pages can't write straight to the phone gallery; long-press → Save is the reliable way inside LINE.
- Share through LINE still needs **Share target picker ON** (R8).

---

# Round 3 (2026-12-11): Share not working + buttons instead of a plain link

## What we know (from the logs)
- Both test phones (Android LINE 26.19.2, iPhone LINE 26.19.0) opened the editor **inside LINE**; the page, template save and image upload all worked (`/api/render` 200 ×4).
- The uploaded images are fine for LINE: JPEG, 188–361 KB (preview limit 1 MB), public HTTPS, 200.
- So Share breaks **on the phone**, after the upload, at the step where LINE's friend picker should open. The server can't see that step.
- Most likely cause: **Share target picker is still OFF** for this LIFF app, so the code skips the picker and shows the full-screen image instead. Not yet proven.

## Plan
1. **See the real cause instead of guessing:** the editor reports every share attempt to the server log: which path ran (LINE picker / phone share sheet / full-screen image), whether the picker is available, and the exact error. This adds a small `POST /api/log` (login required, text cut to 500 characters, printed only).
2. **Chat reply = a card with buttons, not a plain link:** the bot replies with a Flex card in today's day color: "🌼 สวัสดีวัน…", a short line, and a big **"ทำรูปสวัสดี"** button that opens the editor, plus a **"วิธีใช้"** button.
3. **Buttons at the bottom of the chat (rich menu):** two big buttons that are always there: **🌼 ทำรูปสวัสดี** (opens the editor) | **❓ วิธีใช้** (bot replies with short instructions).
   - The menu picture (2500×843) is drawn by headless Chrome from a small HTML file, because Pillow on this Mac can't place Thai vowel and tone marks correctly.
   - A script `setup_richmenu.py` uploads it and makes it the OA's default menu. The OA has no menu now, so nothing is replaced.
4. Fix Share based on what step 1 shows.

## Files
| File | Change |
|---|---|
| `server.py` | `/api/log`; Flex card reply; "วิธีใช้" reply |
| `liff/app.js` | report share path + errors to `/api/log` |
| `richmenu/menu.html` (new) | the menu picture as HTML |
| `setup_richmenu.py` (new) | screenshot → create menu → upload picture → set as default |

## Todo
- [x] S1. `/api/log` + share reporting in the editor
- [x] S2. Flex card reply with buttons + "วิธีใช้" reply
- [x] S3. Rich menu picture + `setup_richmenu.py`, run it
- [x] S4. Share root cause found and fixed (see below)
- [ ] S6. **(you)** Share to a friend again to confirm it arrives
- [x] S5. Review section

## Review (round 3)
**Changed (all in `sawasdee-bot/`):**
- `server.py`:
  - chat replies are now a **Flex card**: header in today's day color with "สวัสดีวัน…" and a blessing, a short line, a big **🌼 ทำรูปสวัสดี** button (opens the editor) and **📖 วิธีใช้**;
  - "วิธีใช้" → step-by-step how-to + card; "สีวันนี้" → the 7 day colors + card;
  - `POST /api/log` (login required, 500 characters, one line) prints what the phone reports.
- `liff/app.js`: every Share tap reports to the log whether the LINE picker / share sheet is available, the OS, inside LINE or not, and the LINE version; it also reports the picker result and any error. Cache tag → `?v=3`.
- **Bottom menu (rich menu)**, new files `richmenu/menu.html` + `setup_richmenu.py`:
  - a full-height menu with a big gradient banner "ทำรูปสวัสดีวันนี้ / แตะเพื่อเริ่ม →" (opens the editor) and 3 tiles: 📖 วิธีใช้, 🎨 สีวันนี้, 💌 ชวนเพื่อน (LINE's "recommend this OA" screen);
  - the picture is drawn by headless Chrome (correct Thai marks; Pillow here has no Thai shaping) → 2500×1686 JPEG, 265 KB;
  - the script deletes its own old menu, creates the new one, uploads the picture and sets it as the default. **Installed on the OA.**
  - Fixed along the way: headless Chrome sometimes stays open after the screenshot, so the script waits for the file and then closes the Chrome it started (own temp profile, never your real Chrome).

**Tested:** LINE's validate API accepted the card, how-to and colors messages; webhook test client: "สวัสดี" → card, "วิธีใช้"/"สีวันนี้" → text + card; `/api/log` 200 with login / 401 without; menu checked on the OA (name, 4 tap actions); menu picture checked visually.

**Still open:** S4: tap Share once on the phone; the log will then show the real cause.

## Share fix (round 3, after the log)
**Symptom:** the friend picker opened, LINE returned `{"status":"success"}`, but the friend received nothing.

**Root cause:** the image message used the wrong field name, `previewContentUrl`. LINE's image message needs **`previewImageUrl`**. The friend picker doesn't check messages, so it reported success but couldn't deliver an image with no preview. Found by sending the same message through the Messaging API, which refused it: `messages[1].previewImageUrl: May not be empty`.

**Fix:** `liff/app.js`: `previewContentUrl` → `previewImageUrl` (one word). Checked: the same image pushed with the corrected field arrived (200). Cache tag `?v=5`.

**Also fixed:** a title dragged near the edge was cut off ("สวัสดีวันศุก" missing "ร์"). Text now shrinks to fit inside the image (`setTextFont` in `app.js`).
