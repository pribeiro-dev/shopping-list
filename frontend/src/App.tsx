import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth/AuthContext";
import Login from "./pages/Login";
import Lists from "./pages/Lists";
import ListDetail from "./pages/ListDetail";
import Admin from "./pages/Admin";
import Settings from "./pages/Settings";
import ChangePassword from "./pages/ChangePassword";

export default function App() {
  const { user, ready } = useAuth();

  if (!ready) {
    return (
      <div className="center-screen">
        <div className="spinner" />
      </div>
    );
  }

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  if (user.must_change_password) {
    return <ChangePassword forced />;
  }

  return (
    <Routes>
      <Route path="/" element={<Lists />} />
      <Route path="/lists/:listId" element={<ListDetail />} />
      <Route path="/settings" element={<Settings />} />
      <Route path="/change-password" element={<ChangePassword />} />
      <Route
        path="/admin"
        element={user.is_admin ? <Admin /> : <Navigate to="/" replace />}
      />
      <Route path="/login" element={<Navigate to="/" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
