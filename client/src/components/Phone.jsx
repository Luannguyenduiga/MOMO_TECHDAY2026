// Khung màn hình kiểu điện thoại, không còn khung/bo góc/bóng: chiếm toàn bộ chiều ngang,
// giữ bố cục mobile bên trong.
export default function Phone({ children }) {
  return (
    <div className="flex min-h-screen w-full items-start justify-center bg-white">
      <div className="relative flex h-dvh w-full flex-col overflow-hidden bg-white font-app">
        {children}
      </div>
    </div>
  );
}

// Thanh 9:41 phía trên đã được bỏ (không còn khung điện thoại). Giữ export để các màn hình vẫn import được.
export function StatusBar() {
  return null;
}
