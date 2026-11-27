docker start khoanda_db_local          # DB dev cho pnpm start:dev
docker compose up -d                   # postgres + ai-service + backend trong Docker
cd server; pnpm start:dev              # backend local cổng 3001 (nạp code mới nhất)
cd client; npm run dev                 # frontend cổng 5173
