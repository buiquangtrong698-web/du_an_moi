import json
import uuid
from urllib.error import HTTPError
from urllib.request import Request, urlopen


BASE_URL = "http://127.0.0.1:8000"


def call(path, method="GET", payload=None, token=None):
    body = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    request = Request(
        BASE_URL + path,
        data=body,
        headers=headers,
        method=method,
    )
    try:
        with urlopen(request, timeout=10) as response:
            raw = response.read()
            return response.status, json.loads(raw) if raw else None
    except HTTPError as error:
        raw = error.read()
        try:
            detail = json.loads(raw)
        except json.JSONDecodeError:
            detail = raw.decode("utf-8", "replace")
        raise AssertionError(f"{method} {path}: HTTP {error.code}: {detail}") from error


def run():
    suffix = uuid.uuid4().hex[:10]
    username = f"smoke_{suffix}"
    email = f"{username}@example.com"

    status, health = call("/api/health")
    assert status == 200 and health["status"] == "ok"

    status, registered = call(
        "/api/auth/register",
        "POST",
        {
            "username": username,
            "email": email,
            "password": "Smoke@123",
            "full_name": "Smoke Test",
            "nickname": "Smoke",
        },
    )
    assert status == 201
    token = registered["access_token"]

    status, logged_in = call(
        "/api/auth/login",
        "POST",
        {"email": email, "password": "Smoke@123"},
    )
    assert status == 200
    token = logged_in["access_token"]

    status, profile = call("/api/auth/me", token=token)
    assert status == 200 and profile["username"] == username

    username_without_email = f"smoke_no_email_{suffix}"
    status, registered_without_email = call(
        "/api/auth/register",
        "POST",
        {
            "username": username_without_email,
            "password": "Smoke@123",
            "full_name": "Smoke Without Email",
            "nickname": "Smoke No Email",
        },
    )
    assert status == 201 and registered_without_email["member"]["email"] is None

    status, logged_in_without_email = call(
        "/api/auth/login",
        "POST",
        {"username": username_without_email, "password": "Smoke@123"},
    )
    assert status == 200

    status, rules = call("/api/rules")
    assert status == 200 and isinstance(rules, list)

    status, events = call("/api/events")
    assert status == 200 and isinstance(events, list)

    status, unread = call("/api/notifications/unread-count", token=token)
    assert status == 200 and unread["unread"] >= 0

    print(json.dumps({
        "health": "ok",
        "register": "ok",
        "login_by_email": "ok",
        "profile": "ok",
        "register_without_email": "ok",
        "login_without_email": "ok",
        "rules": len(rules),
        "events": len(events),
        "unread_notifications": unread["unread"],
    }, ensure_ascii=False))


if __name__ == "__main__":
    run()
