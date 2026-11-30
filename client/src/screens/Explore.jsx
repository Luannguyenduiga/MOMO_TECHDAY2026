import { Link } from 'react-router-dom';
import FeatureScreen from '../components/FeatureScreen.jsx';
import bell from '../assets/figma/bell.svg';

const features = [
  { code: 'F4', tag: 'TRỢ LÝ AI', name: 'Hỏi trợ lý', tone: 'lav' },
  { code: 'F5', tag: 'CHỦ ĐỘNG', name: 'Kiểm trước khi chuyển', tone: 'blush' },
  { code: 'F6', tag: 'CẢNH BÁO', name: 'Phát hiện bất thường', tone: 'blush' },
  { code: 'F7', tag: 'XÁC MINH', name: 'Kiểm nhanh', tone: 'blush' },
  { code: 'F8', tag: 'ĐỒNG HÀNH', name: 'Hỗ trợ khi bị lừa', tone: 'blush' },
  { code: 'F9', tag: 'KHÁM PHÁ', name: 'Chế độ dùng thử', tone: 'lav' },
  { code: 'F10', tag: 'AN TÂM', name: 'Két an toàn', tone: 'lav' },
  { code: 'F11', tag: 'XÁC MINH', name: 'Gửi hóa đơn / sao kê', tone: 'blush' },
];

const toneClass = {
  lav: 'bg-lav',
  blush: 'bg-blush',
};

export default function Explore() {
  return (
    <FeatureScreen
      title="KHOANDA"
      subtitle="Tài chính rõ ràng. An tâm mỗi ngày."
      icon={bell}
      active="home"
    >
      <section className="rounded-2xl bg-mauve p-4 md:self-start md:px-8 md:py-7">
        <p className="text-[10px] font-bold text-[#e8dff4] md:text-[13px]">TÀI CHÍNH THÔNG MINH</p>
        <p className="mt-1 text-[21px] font-bold text-white md:mt-3 md:text-[36px] md:leading-[1.15]">Quản lý tiền. Giữ bình an.</p>
        <p className="mt-1 text-[12px] text-white md:mt-3 md:text-[16px]">
          Một nơi cho chi tiêu, tiết kiệm và bảo vệ bạn.
        </p>
      </section>

      <div className="flex flex-col gap-3.5 md:col-start-2 md:self-start">
      <section className="grid grid-cols-2 gap-2.5">
        {features.map((f) => (
          <Link
            key={f.code}
            to={`/f/${Number(f.code.slice(1))}`}
            className={`flex min-h-[78px] flex-col gap-[7px] rounded-2xl p-3 ${toneClass[f.tone]}`}
          >
            <span className="text-[9px] text-brand">{f.tag}</span>
            <span className="text-[14px] text-ink">
              {f.name}&nbsp;<span className="whitespace-nowrap">›</span>
            </span>
          </Link>
        ))}
      </section>
        <Link to="/f/9" className="text-[12px] font-bold text-brand md:self-start">
          Bắt đầu với 3 tháng dữ liệu mẫu →
        </Link>
      </div>
    </FeatureScreen>
  );
}
