"""
setup_richmenu.py — make the bottom-of-chat menu and set it as the OA's default.

    python setup_richmenu.py

1. Screenshot richmenu/menu.html with headless Chrome -> richmenu/menu.jpg (2500 x 1686, < 1 MB)
2. Delete the old menu made by this script (same name), if any
3. Create the menu (tap areas below), upload the picture, set it as default for everyone

Re-run any time you change menu.html.
"""

import os
import subprocess
import tempfile
import time

import requests
from dotenv import load_dotenv
from PIL import Image

load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env"))

HERE = os.path.dirname(os.path.abspath(__file__))
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
NAME = "sawasdee-main"
W, H = 2500, 1686
BANNER_H = 1020

TOKEN = os.environ["LINE_CHANNEL_ACCESS_TOKEN"]
LIFF_URL = f"https://liff.line.me/{os.environ['LIFF_ID']}"
AUTH = {"Authorization": f"Bearer {TOKEN}"}


def _png_ready(path):
    """True once the screenshot exists and has stopped growing."""
    if not os.path.exists(path):
        return False
    size = os.path.getsize(path)
    time.sleep(0.5)
    return size > 0 and size == os.path.getsize(path)


def render_picture():
    html = os.path.join(HERE, "richmenu", "menu.html")
    png = os.path.join(HERE, "richmenu", "menu.png")
    jpg = os.path.join(HERE, "richmenu", "menu.jpg")
    if os.path.exists(png):
        os.remove(png)
    # Own temporary profile: never touches your real Chrome. Headless Chrome
    # sometimes stays open after writing the screenshot, so we wait for the
    # file and then close the Chrome we started.
    with tempfile.TemporaryDirectory() as profile:
        chrome = subprocess.Popen([
            CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars",
            f"--user-data-dir={profile}", f"--window-size={W},{H}",
            "--virtual-time-budget=10000", f"--screenshot={png}", "file://" + html,
        ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            for _ in range(120):
                if chrome.poll() is not None or _png_ready(png):
                    break
                time.sleep(1)
        finally:
            if chrome.poll() is None:
                chrome.terminate()
                chrome.wait(timeout=10)
    if not _png_ready(png):
        raise SystemExit("Chrome did not produce the screenshot")
    img = Image.open(png).convert("RGB").crop((0, 0, W, H))
    img.save(jpg, "JPEG", quality=88)
    os.remove(png)
    size = os.path.getsize(jpg)
    assert img.size == (W, H), img.size
    assert size < 1_000_000, f"menu.jpg is {size} bytes (LINE max 1 MB)"
    print(f"picture: {jpg} ({size // 1024} KB)")
    return jpg


def main():
    jpg = render_picture()

    basic_id = requests.get("https://api.line.me/v2/bot/info", headers=AUTH, timeout=10).json()["basicId"]

    # remove the previous version of this menu
    for m in requests.get("https://api.line.me/v2/bot/richmenu/list", headers=AUTH, timeout=10).json()["richmenus"]:
        if m["name"] == NAME:
            requests.delete(f"https://api.line.me/v2/bot/richmenu/{m['richMenuId']}", headers=AUTH, timeout=10)
            print("deleted old menu", m["richMenuId"])

    third = W // 3
    tile_h = H - BANNER_H
    menu = {
        "size": {"width": W, "height": H},
        "selected": True,                      # open by default
        "name": NAME,
        "chatBarText": "🌼 เมนู",
        "areas": [
            {"bounds": {"x": 0, "y": 0, "width": W, "height": BANNER_H},
             "action": {"type": "uri", "label": "ทำรูปสวัสดี", "uri": LIFF_URL}},
            {"bounds": {"x": 0, "y": BANNER_H, "width": third, "height": tile_h},
             "action": {"type": "message", "label": "วิธีใช้", "text": "วิธีใช้"}},
            {"bounds": {"x": third, "y": BANNER_H, "width": third, "height": tile_h},
             "action": {"type": "message", "label": "สีวันนี้", "text": "สีวันนี้"}},
            {"bounds": {"x": third * 2, "y": BANNER_H, "width": W - third * 2, "height": tile_h},
             "action": {"type": "uri", "label": "ชวนเพื่อน", "uri": f"https://line.me/R/nv/recommendOA/{basic_id}"}},
        ],
    }
    r = requests.post("https://api.line.me/v2/bot/richmenu", headers=AUTH, json=menu, timeout=10)
    r.raise_for_status()
    menu_id = r.json()["richMenuId"]
    print("created menu", menu_id)

    with open(jpg, "rb") as f:
        r = requests.post(f"https://api-data.line.me/v2/bot/richmenu/{menu_id}/content",
                          headers={**AUTH, "Content-Type": "image/jpeg"}, data=f, timeout=30)
    r.raise_for_status()
    print("uploaded picture")

    r = requests.post(f"https://api.line.me/v2/bot/user/all/richmenu/{menu_id}", headers=AUTH, timeout=10)
    r.raise_for_status()
    print("set as default menu ✅")


if __name__ == "__main__":
    main()
