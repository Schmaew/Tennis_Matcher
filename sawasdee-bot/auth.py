"""
auth.py — turn a LIFF access token into a LINE user id.

1. /oauth2/v2.1/verify  -> token is valid AND was issued to OUR LINE Login channel
2. /v2/profile          -> the user's id
Returns None if anything is wrong.
"""

import os
import requests


def user_id_from_token(access_token):
    if not access_token:
        return None
    try:
        v = requests.get(
            "https://api.line.me/oauth2/v2.1/verify",
            params={"access_token": access_token},
            timeout=10,
        )
        if v.status_code != 200:
            return None
        info = v.json()
        if str(info.get("client_id")) != os.environ["LINE_LOGIN_CHANNEL_ID"] or info.get("expires_in", 0) <= 0:
            return None
        p = requests.get(
            "https://api.line.me/v2/profile",
            headers={"Authorization": f"Bearer {access_token}"},
            timeout=10,
        )
        if p.status_code != 200:
            return None
        return p.json().get("userId")
    except requests.RequestException:
        return None
