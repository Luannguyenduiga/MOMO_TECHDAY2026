#!/bin/sh
# Chạy khi container backend khởi động.
#Đây là file entrypoint của docker, sẽ chạy khi container backend khởi động.
set -e

# Tạo/cập nhật bảng theo prisma/migrations (an toàn khi chạy lại).
node_modules/.bin/prisma migrate deploy

# Seed xoá rồi tạo lại tài khoản minh@khoanda.vn, nên chỉ chạy khi bật RUN_SEED=1.
if [ "$RUN_SEED" = "1" ]; then
  node dist/prisma/seed.js
fi

exec node dist/main
