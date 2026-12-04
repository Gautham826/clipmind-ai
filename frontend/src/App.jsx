import { lazy, Suspense } from "react";
import AdminGuard from "./components/admin/AdminGuard";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import UploadPage from "./pages/UploadPage";
import ResultsPage from "./pages/ResultsPage";
import MyVideosPage from "./pages/MyVideosPage";
import DashboardPage from "./pages/DashboardPage";
import ProfilePage from "./pages/ProfilePage";
import ServerWakeBanner from "./components/ServerWakeBanner";
// Less-used pages load on demand to keep the first download small.
const LandingPage = lazy(() => import("./pages/LandingPage"));
const TranscriptPage = lazy(() => import("./pages/TranscriptPage"));
const AnalyticsPage = lazy(() => import("./pages/AnalyticsPage"));
const EducatorHubPage = lazy(() => import("./pages/EducatorHubPage"));
const HelpPage = lazy(() => import("./pages/HelpPage"));
const SharedWithMePage = lazy(() => import("./pages/SharedWithMePage"));
const ForgotPasswordPage = lazy(() => import("./pages/ForgotPasswordPage"));
const ResetPasswordPage = lazy(() => import("./pages/ResetPasswordPage"));
const QuizPage = lazy(() => import("./pages/QuizPage"));
// Admin pages load on demand, so regular users never download them.
const AdminOverviewPage = lazy(() => import("./pages/admin/AdminOverviewPage"));
const AdminUsersPage = lazy(() => import("./pages/admin/AdminUsersPage"));
const AdminContentPage = lazy(() => import("./pages/admin/AdminContentPage"));
const AdminJobsPage = lazy(() => import("./pages/admin/AdminJobsPage"));
const AdminAuditPage = lazy(() => import("./pages/admin/AdminAuditPage"));
const AdminSettingsPage = lazy(() => import("./pages/admin/AdminSettingsPage"));

function PageFallback() {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center text-on-surface-variant gap-2">
      <span className="material-symbols-outlined animate-spin">progress_activity</span>
      Loading…
    </div>
  );
}

function AdminFallback() {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center text-on-surface-variant gap-2">
      <span className="material-symbols-outlined animate-spin">progress_activity</span>
      Loading admin console…
    </div>
  );
}

// Admin pages are wrapped in AdminGuard (role check); the API enforces it too.
const ADMIN_ROUTES = [
  ["/admin", AdminOverviewPage],
  ["/admin/users", AdminUsersPage],
  ["/admin/content", AdminContentPage],
  ["/admin/jobs", AdminJobsPage],
  ["/admin/audit", AdminAuditPage],
  ["/admin/settings", AdminSettingsPage],
];

function isLoggedIn() {
  return !!localStorage.getItem("access_token");
}
function ProtectedRoute({ children }) {
  return isLoggedIn() ? children : <Navigate to="/login" replace />;
}
function PublicOnlyRoute({ children }) {
  return isLoggedIn() ? <Navigate to="/" replace /> : children;
}
function App() {
  return (
    <BrowserRouter>
      <ServerWakeBanner />
      <Suspense fallback={<PageFallback />}>
      <Routes>
        <Route path="/home" element={<LandingPage />} />
        <Route
          path="/login"
          element={
            <PublicOnlyRoute>
              <LoginPage />
            </PublicOnlyRoute>
          }
        />
        <Route
          path="/forgot-password"
          element={
            <PublicOnlyRoute>
              <ForgotPasswordPage />
            </PublicOnlyRoute>
          }
        />
        {/* Not public-only: a reset link must work even if someone is signed in on this browser. */}
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route
          path="/register"
          element={
            <PublicOnlyRoute>
              <RegisterPage />
            </PublicOnlyRoute>
          }
        />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <UploadPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <DashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/analytics"
          element={
            <ProtectedRoute>
              <AnalyticsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/videos"
          element={
            <ProtectedRoute>
              <MyVideosPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/shared"
          element={
            <ProtectedRoute>
              <SharedWithMePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/videos/:videoId"
          element={
            <ProtectedRoute>
              <ResultsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/videos/:videoId/quiz"
          element={
            <ProtectedRoute>
              <QuizPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/videos/:videoId/transcript"
          element={
            <ProtectedRoute>
              <TranscriptPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/educator"
          element={
            <ProtectedRoute>
              <EducatorHubPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <ProfilePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/help"
          element={
            <ProtectedRoute>
              <HelpPage />
            </ProtectedRoute>
          }
        />
        {ADMIN_ROUTES.map(([path, Page]) => (
          <Route
            key={path}
            path={path}
            element={
              <ProtectedRoute>
                <AdminGuard>
                  <Suspense fallback={<AdminFallback />}>
                    <Page />
                  </Suspense>
                </AdminGuard>
              </ProtectedRoute>
            }
          />
        ))}
      </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
export default App;