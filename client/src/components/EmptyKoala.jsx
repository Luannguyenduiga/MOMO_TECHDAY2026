import mascot from '../assets/figma/landing-mascot.svg';

// Trạng thái trống: linh vật koala mờ và một dòng chữ, dùng khi chưa có gì để hiển thị.
export default function EmptyKoala({ children, compact = false }) {
  return (
    <div className={`flex flex-col items-center gap-2 text-center ${compact ? 'py-3' : 'py-8'}`}>
      <img
        src={mascot}
        alt=""
        aria-hidden="true"
        className={`${compact ? 'h-[60px] w-[46px]' : 'h-[110px] w-[84px]'} opacity-30`}
      />
      <p className="text-[12px] text-muted">{children}</p>
    </div>
  );
}
