import { Route, Routes } from 'react-router-dom';
import Home from './screens/Home.jsx';
import Explore from './screens/Explore.jsx';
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
];

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/explore" element={<Explore />} />
      {features.map((Feature, i) => (
        <Route key={i} path={`/f/${i + 1}`} element={<Feature />} />
      ))}
    </Routes>
  );
}
