import { Link } from 'react-router-dom';
import FeatureScreen from '../components/FeatureScreen.jsx';
import bell from '../assets/figma/bell.svg';

const features = [
  { code: 'F1', tag: 'GHI CHÉP', name: 'Sổ chi tiêu tự động', tone: 'lav' },
  { code: 'F2', tag: 'THẤU HIỂU', name: 'Tổng kết bằng lời', tone: 'lav' },
  { code: 'F3', tag: 'KẾ HOẠCH', name: 'Ngân sách & mục tiêu', tone: 'lav' },
  { code: 'F4', tag: 'TRỢ LÝ AI', name: 'Hỏi trợ lý', tone: 'lav' },
  { code: 'F5', tag: 'CHỦ ĐỘNG', name: 'Kiểm trước khi chuyển', tone: 'blush' },
  { code: 'F6', tag: 'CẢNH BÁO', name: 'Phát hiện bất thường', tone: 'blush' },
  { code: 'F7', tag: 'XÁC MINH', name: 'Kiểm nhanh', tone: 'blush' },
  { code: 'F8', tag: 'ĐỒNG HÀNH', name: 'Hỗ trợ khi bị lừa', tone: 'blush' },
  { code: 'F9', tag: 'KHÁM PHÁ', name: 'Chế độ dùng thử', tone: 'lav' },
  { code: 'F10', tag: 'AN TÂM', name: 'Két an toàn', tone: 'lav' },
];

const toneClass = {
  lav: 'bg-lav',
  blush: 'bg-blush',
};

export default function Explore() {
  return (
    <FeatureScreen
      title="BUBBLES"
      subtitle="Tài chính rõ ràng. An tâm mỗi ngày."
      icon={bell}
      active="home"
    >
      <section className="rounded-2xl bg-brand p-4">
        <p className="text-[10px] font-bold text-[#e8dff4]">TÀI CHÍNH THÔNG MINH</p>
        <p className="mt-1 text-[21px] font-bold text-white">Quản lý tiền. Giữ bình an.</p>
        <p className="mt-1 text-[12px] text-white">
          Một nơi cho chi tiêu, tiết kiệm và bảo vệ bạn.
        </p>
      </section>

      <section className="grid grid-cols-2 gap-2.5">
        {features.map((f) => (
          <Link
            key={f.code}
            to={`/f/${Number(f.code.slice(1))}`}
            className={`flex min-h-[78px] flex-col gap-[7px] rounded-2xl p-3 ${toneClass[f.tone]}`}
          >
            <span className="text-[9px] text-brand">
              {f.code} · {f.tag}
            </span>
            <span className="text-[14px] text-ink">{f.name} ›</span>
          </Link>
        ))}
      </section>

      <Link to="/f/9" className="text-[12px] font-bold text-brand">
        Bắt đầu với 3 tháng dữ liệu mẫu →
      </Link>
    </FeatureScreen>
  );
}
