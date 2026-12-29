# steamCam — Cổng web cộng đồng Hội Bé Cam

**steamCam** là nền tảng web chính thức phục vụ nhóm cộng đồng **Hội Bé Cam**, được xây dựng bằng FastAPI, SQLAlchemy, HTML/CSS/JavaScript và PostgreSQL.

## Chạy local

```powershell
python -m pip install -r requirements.txt
Copy-Item .env.example .env
$env:APP_ENV = "development"
python -m uvicorn api.main:app --reload
```

Mở `http://127.0.0.1:8000`, Swagger tại `/docs`, health check tại `/api/health`.

## Cấu trúc

- `api/main.py`: khởi tạo ứng dụng FastAPI, CORS, static files và gắn router.
- `api/routers/`: các `APIRouter` tách theo miền nghiệp vụ (`auth`, `members`, `events`, `rules`, `notifications`).
- `api/security.py`, `api/dependencies.py`, `api/services.py`: Argon2id, cookie `HttpOnly` + CSRF, thu hồi phiên (`token_version`), chống brute-force đăng nhập, kiểm tra nội dung thật của ảnh tải lên.
- `api/model`: SQLAlchemy models.
- `api/schema`: Pydantic schemas.
- `html`, `css`, `js`: giao diện tiếng Việt.
- `alembic`: migration PostgreSQL/SQLite.
- `tests/`: kiểm thử phân quyền, giới hạn đăng nhập, thu hồi phiên, tranh chỗ cuối sự kiện và kiểm tra tệp ảnh.
- `Dockerfile`, `docker-compose.yml`, `nginx.conf`: triển khai Production.

## Triển khai Vercel

- Bắt buộc cấu hình biến môi trường `DATABASE_URL` (hoặc `POSTGRES_URL`) trỏ tới **PostgreSQL** và `SECRET_KEY` ngẫu nhiên đủ dài.
- Trên môi trường Vercel/Production, ứng dụng sẽ từ chối tự rơi về SQLite để đảm bảo không mất hoặc lệch dữ liệu. Kiểm tra `/api/health` để xác nhận `"database": "postgresql"`.

## Kiểm thử

```powershell
python -m unittest discover -s tests -v
```

## Database migration

```powershell
python -m alembic upgrade head
python -m alembic revision --autogenerate -m "mo ta thay doi"
```

Không commit mật khẩu, `.env` hoặc database local.

## Docker

```powershell
Copy-Item .env.example .env
docker compose up --build -d
docker compose exec api python -m alembic upgrade head
```

API chạy qua `http://localhost:8000`.

## Sao lưu và khôi phục PostgreSQL

Sao lưu:

```powershell
.\scripts\backup-db.ps1
```

Khôi phục:

```powershell
.\scripts\restore-db.ps1 -BackupFile .\backups\steamcam-20261208-160000.sql
```

## Nginx và HTTPS

1. Cấu hình `server_name` trong `nginx.conf`.
2. Proxy sang `127.0.0.1:8000`.
3. Bật HTTPS bằng Certbot trên Ubuntu VPS:

```bash
sudo apt update
sudo apt install nginx certbot python3-certbot-nginx
sudo cp nginx.conf /etc/nginx/sites-available/steamcam
sudo ln -s /etc/nginx/sites-available/steamcam /etc/nginx/sites-enabled/steamcam
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d steamcam.example.com
```
