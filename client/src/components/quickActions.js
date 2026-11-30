// Thao tác nhanh: dùng cho hàng nút trên điện thoại và menu Tính năng trên desktop.
import actionTransfer from '../assets/figma/action-transfer.svg';
import actionAssistant from '../assets/figma/action-assistant.svg';
import actionScanQr from '../assets/figma/action-scan-qr.svg';
import actionMore from '../assets/figma/action-more.svg';
import glyphBill from '../assets/figma/glyph-bill.svg';
import actionSmartWallet from '../assets/figma/action-smart-wallet.svg';

export const quickActions = [
  { label: 'Chuyển tiền', icon: actionTransfer, to: '/f/5' },
  {
    label: 'Soi hóa đơn',
    icon: actionMore,
    glyph: glyphBill,
    glyphClass: 'h-[25px] w-[18px]',
    to: '/f/11',
  },
  { label: 'Hỏi AI', icon: actionAssistant, to: '/f/4' },
  { label: 'Quét QR', icon: actionScanQr, to: '/scan-qr' },
  { label: 'Smart Wallet', icon: actionSmartWallet, to: '/explore' },
];
