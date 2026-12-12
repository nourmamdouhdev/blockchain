import { Navigate, Route, Routes } from 'react-router-dom';
import { loadSession } from './api.js';
import { HomePage, LoginPage, OtpPage, RegisterPage } from './pages/AuthPages.jsx';
import { AdminHome, ManageElectionPage, NewElectionPage } from './pages/AdminPages.jsx';
import { AuditPage, BallotPage, ElectionsPage, ReceiptPage, VerifyPage } from './pages/VoterPages.jsx';

function RequireAuth({ children, admin = false }) {
  const session = loadSession();
  if (!session) return <Navigate to="/login" replace />;
  if (admin && session.user.role !== 'admin') return <Navigate to="/elections" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/otp" element={<OtpPage />} />
      <Route path="/elections" element={<RequireAuth><ElectionsPage /></RequireAuth>} />
      <Route path="/elections/:id" element={<RequireAuth><BallotPage /></RequireAuth>} />
      <Route path="/receipt" element={<RequireAuth><ReceiptPage /></RequireAuth>} />
      <Route path="/verify" element={<VerifyPage />} />
      <Route path="/audit" element={<AuditPage />} />
      <Route path="/admin" element={<RequireAuth admin><AdminHome /></RequireAuth>} />
      <Route path="/admin/elections/new" element={<RequireAuth admin><NewElectionPage /></RequireAuth>} />
      <Route path="/admin/elections/:id" element={<RequireAuth admin><ManageElectionPage /></RequireAuth>} />
    </Routes>
  );
}
