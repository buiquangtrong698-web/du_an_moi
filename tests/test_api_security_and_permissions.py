import base64
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
import io
import os
from pathlib import Path
import tempfile
import threading
import unittest

from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import sessionmaker

from api.database import get_db, normalize_database_url
from api.main import app
from api.model import Base, Event, Member, Rule
from api.security import (
    CSRF_COOKIE_NAME,
    CSRF_HEADER_NAME,
    TOKEN_COOKIE_NAME,
    create_access_token,
    hash_password,
)


def make_png_bytes(color: tuple[int, int, int] = (249, 115, 22)) -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (32, 32), color=color)
    img.save(buf, format="PNG")
    return buf.getvalue()


class ApiSecurityAndPermissionsTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp_dir = tempfile.TemporaryDirectory()
        tmp_path = Path(self._tmp_dir.name)
        self.db_file = tmp_path / "test_steamcam.db"
        self.upload_dir = tmp_path / "uploads"
        self.upload_dir.mkdir(parents=True, exist_ok=True)
        self._old_upload_dir = os.environ.get("UPLOAD_DIR")
        os.environ["UPLOAD_DIR"] = str(self.upload_dir)

        self.engine = create_engine(
            f"sqlite:///{self.db_file.as_posix()}",
            connect_args={"check_same_thread": False, "timeout": 30},
        )

        @event.listens_for(self.engine, "connect")
        def _configure_sqlite(connection, _):
            cursor = connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.execute("PRAGMA busy_timeout=30000")
            cursor.close()

        Base.metadata.create_all(bind=self.engine)
        self.TestingSessionLocal = sessionmaker(
            bind=self.engine, autoflush=False, expire_on_commit=False
        )

        def override_get_db():
            db = self.TestingSessionLocal()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_get_db
        self.client = TestClient(app)

    def tearDown(self) -> None:
        app.dependency_overrides.clear()
        self.client.close()
        self.engine.dispose()
        if self._old_upload_dir is None:
            os.environ.pop("UPLOAD_DIR", None)
        else:
            os.environ["UPLOAD_DIR"] = self._old_upload_dir
        self._tmp_dir.cleanup()

    def _create_member(
        self,
        username: str,
        *,
        password: str = "Secret@123",
        role: str = "user",
        position: str = "Thành viên",
        is_active: bool = True,
    ) -> tuple[Member, str]:
        with self.TestingSessionLocal() as db:
            member = Member(
                username=username,
                email=f"{username}@example.com",
                full_name=f"Member {username}",
                nickname=username,
                role=role,
                position=position,
                is_active=is_active,
                token_version=0,
                password_hash=hash_password(password),
            )
            db.add(member)
            db.commit()
            db.refresh(member)
            token = create_access_token(member.id, member.token_version)
            return member, token

    def test_vercel_and_production_reject_sqlite_fallback(self) -> None:
        with self.assertRaises(RuntimeError):
            normalize_database_url(None, is_vercel=True, allow_sqlite_override=False)

        with self.assertRaises(RuntimeError):
            normalize_database_url(
                "sqlite:///tmp/test.db",
                is_vercel=False,
                app_env="production",
                allow_sqlite_override=False,
            )

        pg_url = normalize_database_url(
            "postgres://steamcam:secret@db.example.com:5432/steamcam?sslmode=require&pgbouncer=true&supa=base-pooler.x",
            is_vercel=True,
            app_env="production",
            allow_sqlite_override=False,
        )
        self.assertEqual(
            pg_url,
            "postgresql+psycopg://steamcam:secret@db.example.com:5432/steamcam?sslmode=require",
        )

        # Trên Vercel khi chưa cấu hình DATABASE_URL (mặc định allow_sqlite_override=None),
        # hệ thống rơi an toàn về /tmp/steamcam.db thay vì crash serverless function
        vercel_fallback = normalize_database_url(None, is_vercel=True)
        self.assertTrue(vercel_fallback.startswith("sqlite:///"))
        self.assertTrue(vercel_fallback.endswith("/steamcam.db"))

    def test_regular_user_forbidden_from_admin_and_leader_endpoints(self) -> None:
        admin, _ = self._create_member("admin1", role="admin")
        user, user_token = self._create_member("normal_user", role="user")
        target, _ = self._create_member("target_user", role="user")

        with self.TestingSessionLocal() as db:
            rule = Rule(title="Quy định 1", content="Nội dung 1", position=1, created_by=admin.id)
            ev = Event(
                title="Offline Hội Bé Cam",
                description="Buổi gặp mặt",
                category="Giao lưu",
                starts_at=datetime.now() + timedelta(days=3),
                location="Discord",
                capacity=10,
                created_by=admin.id,
            )
            db.add_all([rule, ev])
            db.commit()
            db.refresh(rule)
            db.refresh(ev)

        headers = {"Authorization": f"Bearer {user_token}"}

        self.assertEqual(self.client.get("/api/admin/stats", headers=headers).status_code, 403)
        self.assertEqual(self.client.get("/api/admin/members", headers=headers).status_code, 403)
        self.assertEqual(
            self.client.patch(
                f"/api/admin/members/{target.id}",
                json={"is_active": False},
                headers=headers,
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                "/api/rules",
                json={"title": "Rule X", "content": "Content X", "position": 2},
                headers=headers,
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/rules/{rule.id}",
                json={"title": "Edited"},
                headers=headers,
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.delete(f"/api/rules/{rule.id}", headers=headers).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                "/api/events",
                json={
                    "title": "Sự kiện mới",
                    "description": "Mô tả",
                    "category": "Học tập",
                    "starts_at": (datetime.now() + timedelta(days=5)).isoformat(),
                    "location": "Online",
                    "capacity": 20,
                },
                headers=headers,
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/events/{ev.id}",
                json={"title": "Đổi tên"},
                headers=headers,
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.delete(f"/api/events/{ev.id}", headers=headers).status_code,
            403,
        )
        self.assertEqual(
            self.client.get(
                f"/api/events/{ev.id}/registrations/export",
                headers=headers,
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/leader/members/{target.id}/position",
                json={"position": "Phó nhóm"},
                headers=headers,
            ).status_code,
            403,
        )

        # Admin không phải Trưởng nhóm cũng không được sửa chức vụ thành viên
        _, admin_token = self._create_member("admin_non_leader", role="admin", position="Thành viên")
        self.assertEqual(
            self.client.patch(
                f"/api/leader/members/{user.id}/position",
                json={"position": "Phó nhóm"},
                headers={"Authorization": f"Bearer {admin_token}"},
            ).status_code,
            403,
        )

        # Trưởng nhóm sửa chức vụ hợp lệ, nhưng không thể tạo 2 Trưởng nhóm cùng lúc
        _, leader_token = self._create_member("team_leader", role="user", position="Trưởng nhóm")
        ok_resp = self.client.patch(
            f"/api/leader/members/{user.id}/position",
            json={"position": "Phó nhóm"},
            headers={"Authorization": f"Bearer {leader_token}"},
        )
        self.assertEqual(ok_resp.status_code, 200)
        self.assertEqual(ok_resp.json()["position"], "Phó nhóm")

        dup_leader_resp = self.client.patch(
            f"/api/leader/members/{user.id}/position",
            json={"position": "Trưởng nhóm"},
            headers={"Authorization": f"Bearer {leader_token}"},
        )
        self.assertEqual(dup_leader_resp.status_code, 409)

    def test_cannot_lock_or_demote_last_active_admin(self) -> None:
        admin1, admin1_token = self._create_member("admin_one", role="admin")
        admin2, _ = self._create_member("admin_two", role="admin")
        h1 = {"Authorization": f"Bearer {admin1_token}"}

        # Admin 1 không được tự khóa hoặc tự hạ quyền chính mình
        self.assertEqual(
            self.client.patch(
                f"/api/admin/members/{admin1.id}",
                json={"is_active": False},
                headers=h1,
            ).status_code,
            409,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/admin/members/{admin1.id}",
                json={"role": "user"},
                headers=h1,
            ).status_code,
            409,
        )

        # Khi có 2 admin, Admin 1 được phép khóa Admin 2
        lock_second = self.client.patch(
            f"/api/admin/members/{admin2.id}",
            json={"is_active": False},
            headers=h1,
        )
        self.assertEqual(lock_second.status_code, 200)
        self.assertFalse(lock_second.json()["is_active"])

        # Giờ chỉ còn duy nhất Admin 1 đang hoạt động -> tự hạ quyền vẫn bị chặn 409
        self.assertEqual(
            self.client.patch(
                f"/api/admin/members/{admin1.id}",
                json={"role": "user"},
                headers=h1,
            ).status_code,
            409,
        )

    def test_two_users_compete_for_last_event_seat(self) -> None:
        admin, _ = self._create_member("event_admin", role="admin")
        _, token_a = self._create_member("racer_a", role="user")
        _, token_b = self._create_member("racer_b", role="user")

        with self.TestingSessionLocal() as db:
            event_obj = Event(
                title="Sự kiện 1 chỗ cuối",
                description="Kiểm tra tranh chỗ cuối ở tầng SQL",
                category="Workshop",
                starts_at=datetime.now() + timedelta(days=2),
                location="Phòng Lab",
                capacity=1,
                attendee_count=0,
                created_by=admin.id,
            )
            db.add(event_obj)
            db.commit()
            db.refresh(event_obj)
            event_id = event_obj.id

        barrier = threading.Barrier(2)

        def attempt_register(token: str) -> int:
            local_client = TestClient(app)
            try:
                barrier.wait(timeout=5)
                resp = local_client.post(
                    f"/api/events/{event_id}/registrations",
                    headers={"Authorization": f"Bearer {token}"},
                )
                return resp.status_code
            finally:
                local_client.close()

        with ThreadPoolExecutor(max_workers=2) as pool:
            statuses = list(pool.map(attempt_register, [token_a, token_b]))

        self.assertEqual(sorted(statuses), [200, 409])

        with self.TestingSessionLocal() as db:
            refreshed = db.scalar(select(Event).where(Event.id == event_id))
            self.assertIsNotNone(refreshed)
            self.assertEqual(refreshed.attendee_count, 1)

    def test_login_rate_limit_by_account_and_ip(self) -> None:
        self._create_member("rate_user", password="CorrectPassword!1")
        ip_headers = {"X-Forwarded-For": "203.0.113.55"}

        for _ in range(5):
            res = self.client.post(
                "/api/auth/login",
                json={"username": "rate_user", "password": "WrongPassword"},
                headers=ip_headers,
            )
            self.assertEqual(res.status_code, 401)

        # Lần thứ 6 bị chặn 429 kể cả khi nhập mật khẩu đúng
        blocked = self.client.post(
            "/api/auth/login",
            json={"username": "rate_user", "password": "CorrectPassword!1"},
            headers=ip_headers,
        )
        self.assertEqual(blocked.status_code, 429)

        # Giới hạn theo IP khi dò nhiều tài khoản khác nhau (15 lần)
        attacker_headers = {"X-Forwarded-For": "198.51.100.99"}
        for idx in range(15):
            res = self.client.post(
                "/api/auth/login",
                json={"username": f"unknown_acc_{idx}", "password": "bad"},
                headers=attacker_headers,
            )
            self.assertEqual(res.status_code, 401)

        ip_blocked = self.client.post(
            "/api/auth/login",
            json={"username": "another_target", "password": "bad"},
            headers=attacker_headers,
        )
        self.assertEqual(ip_blocked.status_code, 429)

    def test_session_revocation_on_password_change_account_lock_and_logout(self) -> None:
        admin, admin_token = self._create_member("sec_admin", role="admin")
        user, old_token = self._create_member("sec_user", password="OldPassword@1")

        # 1. Đổi mật khẩu -> token cũ hết hiệu lực ngay lập tức
        change_res = self.client.post(
            "/api/auth/change-password",
            json={
                "current_password": "OldPassword@1",
                "new_password": "NewPassword@2",
            },
            headers={"Authorization": f"Bearer {old_token}"},
        )
        self.assertEqual(change_res.status_code, 200)
        rotated_token = change_res.json()["access_token"]

        self.assertEqual(
            self.client.get(
                "/api/auth/me",
                headers={"Authorization": f"Bearer {old_token}"},
            ).status_code,
            401,
        )
        self.assertEqual(
            self.client.get(
                "/api/auth/me",
                headers={"Authorization": f"Bearer {rotated_token}"},
            ).status_code,
            200,
        )

        # 2. Admin khóa tài khoản (và kể cả sau đó mở khóa lại), token cũ vẫn vĩnh viễn vô hiệu
        lock_res = self.client.patch(
            f"/api/admin/members/{user.id}",
            json={"is_active": False},
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        self.assertEqual(lock_res.status_code, 200)
        self.assertEqual(
            self.client.get(
                "/api/auth/me",
                headers={"Authorization": f"Bearer {rotated_token}"},
            ).status_code,
            401,
        )

        unlock_res = self.client.patch(
            f"/api/admin/members/{user.id}",
            json={"is_active": True},
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        self.assertEqual(unlock_res.status_code, 200)
        self.assertEqual(
            self.client.get(
                "/api/auth/me",
                headers={"Authorization": f"Bearer {rotated_token}"},
            ).status_code,
            401,
        )

        # 3. Đăng nhập lại rồi đăng xuất -> token bị thu hồi ngay
        relogin = self.client.post(
            "/api/auth/login",
            json={"username": "sec_user", "password": "NewPassword@2"},
        )
        self.assertEqual(relogin.status_code, 200)
        fresh_token = relogin.json()["access_token"]

        logout_res = self.client.post(
            "/api/auth/logout",
            headers={"Authorization": f"Bearer {fresh_token}"},
        )
        self.assertEqual(logout_res.status_code, 200)
        self.assertEqual(
            self.client.get(
                "/api/auth/me",
                headers={"Authorization": f"Bearer {fresh_token}"},
            ).status_code,
            401,
        )

    def test_httponly_cookie_and_csrf_protection(self) -> None:
        self._create_member("cookie_user", password="CookiePass!1")
        login_res = self.client.post(
            "/api/auth/login",
            json={"username": "cookie_user", "password": "CookiePass!1"},
        )
        self.assertEqual(login_res.status_code, 200)
        set_cookie_headers = login_res.headers.get_list("set-cookie")
        access_cookie_header = next(
            (h for h in set_cookie_headers if TOKEN_COOKIE_NAME in h), ""
        )
        self.assertIn("HttpOnly", access_cookie_header)
        csrf_token = self.client.cookies.get(CSRF_COOKIE_NAME)
        self.assertTrue(csrf_token)

        # GET hoạt động qua cookie HttpOnly mà không cần Authorization header
        me_res = self.client.get("/api/auth/me")
        self.assertEqual(me_res.status_code, 200)
        self.assertEqual(me_res.json()["username"], "cookie_user")

        # PATCH bằng cookie nhưng thiếu X-CSRF-Token -> bị chặn 403
        no_csrf = self.client.patch("/api/auth/me", json={"nickname": "Hacker"})
        self.assertEqual(no_csrf.status_code, 403)

        # PATCH bằng cookie kèm đúng X-CSRF-Token -> thành công 200
        with_csrf = self.client.patch(
            "/api/auth/me",
            json={"nickname": "Bé Cam Chính Chủ"},
            headers={CSRF_HEADER_NAME: csrf_token},
        )
        self.assertEqual(with_csrf.status_code, 200)
        self.assertEqual(with_csrf.json()["nickname"], "Bé Cam Chính Chủ")

    def test_upload_and_data_uri_validate_real_image_content(self) -> None:
        _, token = self._create_member("upload_user")
        auth_header = {"Authorization": f"Bearer {token}"}

        # 1. File giả mạo đuôi .png + Content-Type: image/png nhưng nội dung là HTML/script
        fake_upload = self.client.post(
            "/api/upload/avatar",
            files={"file": ("avatar.png", b"<html><script>alert(1)</script></html>", "image/png")},
            headers=auth_header,
        )
        self.assertEqual(fake_upload.status_code, 415)

        # 2. File có magic bytes PNG ở đầu nhưng dữ liệu ảnh hỏng/giả mạo
        corrupt_png = b"\x89PNG\r\n\x1a\nnot-a-valid-png-stream"
        corrupt_upload = self.client.post(
            "/api/upload/avatar",
            files={"file": ("corrupt.png", corrupt_png, "image/png")},
            headers=auth_header,
        )
        self.assertEqual(corrupt_upload.status_code, 415)

        # 3. avatar_url chứa javascript: hoặc data URI giả bị từ chối
        xss_avatar = self.client.patch(
            "/api/auth/me",
            json={"avatar_url": "javascript:alert(document.domain)"},
            headers=auth_header,
        )
        self.assertEqual(xss_avatar.status_code, 422)

        fake_b64 = base64.b64encode(b"<svg onload=alert(1)>").decode("ascii")
        fake_data_uri = self.client.patch(
            "/api/auth/me",
            json={"avatar_url": f"data:image/png;base64,{fake_b64}"},
            headers=auth_header,
        )
        self.assertEqual(fake_data_uri.status_code, 415)

        # 4. Ảnh PNG thật hợp lệ được chấp nhận ở cả multipart upload và data URI
        valid_png = make_png_bytes()
        ok_upload = self.client.post(
            "/api/upload/avatar",
            files={"file": ("real.png", valid_png, "image/png")},
            headers=auth_header,
        )
        self.assertEqual(ok_upload.status_code, 200)
        self.assertTrue(ok_upload.json()["url"].endswith(".png"))

        valid_data_uri = f"data:image/png;base64,{base64.b64encode(valid_png).decode('ascii')}"
        ok_patch = self.client.patch(
            "/api/auth/me",
            json={"avatar_url": valid_data_uri},
            headers=auth_header,
        )
        self.assertEqual(ok_patch.status_code, 200)
        self.assertTrue(ok_patch.json()["avatar_url"].startswith("data:image/png;base64,"))

    def test_member_online_status_tracks_login_logout_and_expiry(self) -> None:
        admin, admin_token = self._create_member("status_admin", role="admin")
        offline_user, existing_token = self._create_member(
            "status_user", password="StatusPass!1"
        )

        # 1. Thành viên chưa đăng nhập -> is_online = False trong danh sách thành viên
        members_res = self.client.get("/api/members")
        self.assertEqual(members_res.status_code, 200)
        by_username = {m["username"]: m for m in members_res.json()}
        self.assertFalse(by_username["status_user"]["is_online"])

        # 2. Đăng ký tài khoản mới -> đăng nhập ngay -> is_online = True
        reg_res = self.client.post(
            "/api/auth/register",
            json={
                "username": "new_online_member",
                "password": "StatusPass!1",
                "full_name": "Thành Viên Mới",
                "nickname": "newbie",
            },
        )
        self.assertEqual(reg_res.status_code, 201)
        self.assertTrue(reg_res.json()["member"]["is_online"])
        reg_token = reg_res.json()["access_token"]

        # 3. Đăng xuất tài khoản vừa đăng ký -> chuyển về is_online = False
        reg_logout = self.client.post(
            "/api/auth/logout",
            headers={"Authorization": f"Bearer {reg_token}"},
        )
        self.assertEqual(reg_logout.status_code, 200)
        members_after_reg_logout = {
            m["username"]: m for m in self.client.get("/api/members").json()
        }
        self.assertFalse(members_after_reg_logout["new_online_member"]["is_online"])

        # 4. Phiên hợp lệ có sẵn gọi /api/auth/me -> đồng bộ is_online = True
        me_res = self.client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {existing_token}"},
        )
        self.assertEqual(me_res.status_code, 200)
        self.assertTrue(me_res.json()["is_online"])

        # 5. Đăng xuất -> is_online = False, sau đó đăng nhập lại -> is_online = True
        self.assertEqual(
            self.client.post(
                "/api/auth/logout",
                headers={"Authorization": f"Bearer {existing_token}"},
            ).status_code,
            200,
        )
        self.assertFalse(
            {m["username"]: m for m in self.client.get("/api/members").json()}[
                "status_user"
            ]["is_online"]
        )

        login_res = self.client.post(
            "/api/auth/login",
            json={"username": "status_user", "password": "StatusPass!1"},
        )
        self.assertEqual(login_res.status_code, 200)
        self.assertTrue(login_res.json()["member"]["is_online"])
        self.assertTrue(
            {m["username"]: m for m in self.client.get("/api/members").json()}[
                "status_user"
            ]["is_online"]
        )

        # 6. Khi phiên hết hạn (session_expires_at < hiện tại) -> is_online = False
        with self.TestingSessionLocal() as db:
            db_user = db.get(Member, offline_user.id)
            assert db_user is not None
            db_user.session_expires_at = datetime.now() - timedelta(minutes=1)
            db.commit()

        self.assertFalse(
            {m["username"]: m for m in self.client.get("/api/members").json()}[
                "status_user"
            ]["is_online"]
        )

        # 7. Đăng nhập lại rồi bị Admin khóa tài khoản -> phiên bị thu hồi & is_online = False
        relogin_res = self.client.post(
            "/api/auth/login",
            json={"username": "status_user", "password": "StatusPass!1"},
        )
        self.assertEqual(relogin_res.status_code, 200)
        lock_res = self.client.patch(
            f"/api/admin/members/{offline_user.id}",
            json={"is_active": False},
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        self.assertEqual(lock_res.status_code, 200)
        self.assertFalse(lock_res.json()["is_online"])


if __name__ == "__main__":
    unittest.main()
