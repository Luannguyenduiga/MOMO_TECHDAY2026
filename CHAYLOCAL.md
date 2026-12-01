docker start khoanda_db_local          # DB dev cho pnpm start:dev
docker compose up -d                   # postgres + ai-service + backend trong Docker
cd server; pnpm start:dev              # backend local cổng 3001 (nạp code mới nhất)
cd client; npm run dev                 # frontend cổng 5173

## Ollama fallback trên prod (tầng 3: key1 → key2 → Ollama, chỉ endpoint classify)

# Model khoanda-classify chạy trên laptop này, prod (Render) gọi qua Tailscale Funnel.

# URL cố định đã gắn vào Render: FALLBACK_AI_BASE_URL=https://laptop-tk2qqps3.tail602127.ts.net/v1

# Chỉ cần sống LÚC DEMO. Laptop tắt -> app vẫn chạy bằng Gemini + dự phòng backend (không hỏng).

# --- Trước demo ~15 phút, bật PowerShell kiểm 3 thứ ---

# 1. Laptop không sleep: cắm điện, tắt chế độ ngủ.

# 2. Ollama đang chạy + nghe 0.0.0.0 (phải thấy 200):

curl http://localhost:11434/v1/models

# Nếu không chạy: mở app Ollama. Env đã setx sẵn (OLLAMA_HOST=0.0.0.0, OLLAMA_ORIGINS=*, KEEP_ALIVE=-1).

# 3. Tailscale Funnel đang bật (phải thấy "Funnel on"):

tailscale funnel status

# Nếu tắt, bật lại:

tailscale funnel --bg 11434

# (nếu 'tailscale' không có trong PATH, dùng: & "C:\Program Files\Tailscale\tailscale.exe" ...)

# --- Kiểm nhanh toàn chuỗi từ ngoài (mở trên điện thoại 4G, KHÔNG dùng wifi nhà) ---

# Vào: https://laptop-tk2qqps3.tail602127.ts.net/v1/models  -> thấy JSON có khoanda-classify là OK.

# (Test trên chính laptop sẽ ra 403 giả do nội bộ tailnet — phải test từ mạng ngoài.)
