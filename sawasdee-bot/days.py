"""
days.py — today's Thai day (Bangkok time) -> name, color, greeting, blessing.
"""

import random
from datetime import datetime
from zoneinfo import ZoneInfo

BANGKOK = ZoneInfo("Asia/Bangkok")

# Index = Python weekday() (Monday = 0).
# color = background, ink = darker shade for text outlines.
DAYS = [
    {"name": "จันทร์",     "color": "#FFD93B", "ink": "#8A6D00"},
    {"name": "อังคาร",     "color": "#FF8FC8", "ink": "#9C1F63"},
    {"name": "พุธ",        "color": "#4CC26A", "ink": "#1E6B34"},
    {"name": "พฤหัสบดี",   "color": "#FF9A3C", "ink": "#9A4A00"},
    {"name": "ศุกร์",       "color": "#5BC0F0", "ink": "#145F86"},
    {"name": "เสาร์",       "color": "#9B6BD6", "ink": "#4B2580"},
    {"name": "อาทิตย์",     "color": "#F0484A", "ink": "#8A1416"},
]

BLESSINGS = [
    "ขอให้มีความสุขมาก ๆ",
    "ขอให้สุขภาพแข็งแรง",
    "ขอให้เป็นวันที่ดี",
    "คิดถึงเสมอ",
    "ขอให้โชคดีตลอดวัน",
    "ขอให้เงินทองไหลมาเทมา",
    "ยิ้มรับวันใหม่ สดใสทั้งวัน",
    "ขอให้ทุกอย่างราบรื่น",
]


def today(now=None):
    """Return today's day info (Bangkok time) plus all blessings."""
    now = now or datetime.now(BANGKOK)
    day = DAYS[now.weekday()]
    return {
        **day,
        "greeting": f"สวัสดีวัน{day['name']}",
        "blessings": BLESSINGS,
        "blessing": random.choice(BLESSINGS),
    }
