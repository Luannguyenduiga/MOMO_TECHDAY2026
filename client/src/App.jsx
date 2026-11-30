import { Route, Routes } from 'react-router-dom';
import Home from './screens/Home.jsx';
import Explore from './screens/Explore.jsx';
import { LoginScreen, RegisterScreen } from './screens/Auth.jsx';
import {
  FaceIdScreen,
  NotificationsScreen,
  PinScreen,
  ProfileScreen,
} from './screens/Account.jsx';
import {
  F1Ledger,
  F2Summary,
  F3Budget,
  F4Assistant,
  F5PreTransfer,
  F6Anomaly,
  F7QuickCheck,
  F8ScamSupport,
  F9DemoMode,
  F10Vault,
} from './screens/Features.jsx';
import UploadStatement from './screens/UploadStatement.jsx';
import LandingPage from './screens/LandingPage.jsx';
import ScanQr from './screens/ScanQr.jsx';
import TopupScreen from './screens/Topup.jsx';

const features = [
  F1Ledger,
  F2Summary,
  F3Budget,
  F4Assistant,
  F5PreTransfer,
  F6Anomaly,
  F7QuickCheck,
  F8ScamSupport,
  F9DemoMode,
  F10Vault,
  UploadStatement, // /f/11
];

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/home" element={<Home />} />
      <Route path="/explore" element={<Explore />} />
      <Route path="/login" element={<LoginScreen />} />
      <Route path="/register" element={<RegisterScreen />} />
      <Route path="/profile" element={<ProfileScreen />} />
      <Route path="/pin" element={<PinScreen />} />
      <Route path="/face-id" element={<FaceIdScreen />} />
      <Route path="/notifications" element={<NotificationsScreen />} />
      <Route path="/scan-qr" element={<ScanQr />} />
      <Route path="/topup" element={<TopupScreen />} />
      {features.map((Feature, i) => (
        <Route key={i} path={`/f/${i + 1}`} element={<Feature />} />
      ))}
    </Routes>
  );
}
