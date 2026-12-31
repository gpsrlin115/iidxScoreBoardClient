import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { useAuthStore } from './store/authStore';
// Side-effect import: subscribes to auth identity changes and drops every
// per-user cache. Must be imported exactly once, at the app entry.
import './store/sessionReset';
import { authApi } from './api/auth';
import ProtectedRoute from './components/guards/ProtectedRoute';
import ProtectedLayout from './components/layout/ProtectedLayout';
import GlobalLoadingOverlay from './components/common/GlobalLoadingOverlay';
import ErrorBoundary from './components/common/ErrorBoundary';
import NavigationBridge from './components/routing/NavigationBridge';
import KonamiEasterEgg from './components/easter-egg/KonamiEasterEgg';
import NotFoundPage from './pages/errors/NotFoundPage';
import TeapotPage from './pages/errors/TeapotPage';
import { TEAPOT_PATH } from './constants/teapot';
import Login from './pages/Login';
import Signup from './pages/Signup';
import FindAccount from './pages/FindAccount';
import ResetPasswordConfirm from './pages/ResetPasswordConfirm';
import Ddr from './pages/Ddr';
import GoogleSignup from './pages/GoogleSignup';
import { RouteContentSpinner } from './components/common/Spinner';
import { ENABLE_LAYOUT_ANALYSIS, ENABLE_NOTE_RADAR, ENABLE_NOTE_RADAR_GROWTH, ENABLE_RIVAL_COLLECTION } from './config/features';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Scores = lazy(() => import('./pages/Scores'));
const TierTable = lazy(() => import('./pages/TierTable'));
const CsvUpload = lazy(() => import('./pages/CsvUpload'));
const AdminTierTable = lazy(() => import('./pages/AdminTierTable'));
const AdminCrawlerBudget = lazy(() => import('./pages/AdminCrawlerBudget'));
const Profile = lazy(() => import('./pages/Profile'));
const PublicTierTable = lazy(() => import('./pages/PublicTierTable'));
const LayoutAnalysis = lazy(() => import('./pages/LayoutAnalysis'));
const IidxLinkPopup = lazy(() => import('./pages/IidxLinkPopup'));
const NoteRadarLayout = lazy(() => import('./pages/NoteRadarLayout'));
const NoteRadar = lazy(() => import('./pages/NoteRadar'));
const NoteRadarCategory = lazy(() => import('./pages/NoteRadarCategory'));
const NoteRadarGrowth = ENABLE_NOTE_RADAR_GROWTH ? lazy(() => import('./pages/NoteRadarGrowth')) : null;
const NoteRadarGoals = lazy(() => import('./pages/NoteRadarGoals'));
const NoteRadarImport = lazy(() => import('./pages/NoteRadarImport'));

/**
 * 🎓 학습 포인트: 중첩 라우트 (Nested Routes) 패턴
 *
 * 이전 방식 (Wrapper 패턴):
 *   <Route path="/" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
 *   <Route path="/scores" element={<ProtectedRoute><Scores /></ProtectedRoute>} />
 *   → 각 라우트마다 ProtectedRoute와 Header를 반복해야 함
 *
 * 개선된 방식 (Layout 라우트 + Outlet):
 *   <Route element={<ProtectedRoute><ProtectedLayout /></ProtectedRoute>}>
 *     <Route path="/" element={<Dashboard />} />      ← Outlet에 렌더링
 *     <Route path="/scores" element={<Scores />} />   ← Outlet에 렌더링
 *   </Route>
 *   → 부모 라우트가 한 번에 인증 + 레이아웃을 처리
 *   → 자식 라우트는 순수한 콘텐츠만 담당
 */

/**
 * 라우트 정의 + 최상위 ErrorBoundary
 *
 * 🎓 왜 App에서 분리했나요?
 * useLocation()은 <Router> 안에서만 호출할 수 있는데, App 자신이 <Router>를
 * 렌더링하므로 App 레벨에서는 쓸 수 없습니다. 한 단계 안쪽 컴포넌트로 빼면
 * 현재 경로를 읽어 ErrorBoundary의 resetKey로 넘길 수 있습니다.
 */
function AppRoutes() {
  const location = useLocation();

  return (
    /**
     * resetKey에 경로를 넘기면 사용자가 다른 메뉴로 이동할 때 에러 상태가
     * 자동으로 풀립니다. 이게 없으면 한 페이지에서 렌더 에러가 난 뒤
     * 어디로 이동해도 계속 에러 화면에 갇힙니다.
     */
    <ErrorBoundary resetKey={`${location.pathname}${location.search}`}>
      <Routes>
        {/* ───────────────────────────────────────────────
         * 공개 라우트 (로그인 없이 접근 가능)
         * ─────────────────────────────────────────────── */}
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/signup/google" element={<GoogleSignup />} />
        <Route path="/find-account" element={<FindAccount />} />
        <Route path="/reset-password" element={<ResetPasswordConfirm />} />
        <Route path="/ddr" element={<Ddr />} />
        <Route
          path="/shared/tier-table/:shareId"
          element={
            <Suspense fallback={<RouteContentSpinner />}>
              <PublicTierTable />
            </Suspense>
          }
        />
        {/* 북마클릿이 eagate 프로필에서 여는 IIDX 코드 연결 팝업. 로그인 확인은 페이지가 직접 하고,
            로그인 화면으로 보내지 않는다(새 로그인에서는 앞서 시작한 연결 시도를 쓸 수 없다).
            서버 수집 공개 전(ENABLE_RIVAL_COLLECTION 꺼짐)에는 등록하지 않아 404 화면이 나온다. */}
        {ENABLE_RIVAL_COLLECTION && (
          <Route
            path="/crawler/iidx-link"
            element={
              <Suspense fallback={<RouteContentSpinner />}>
                <IidxLinkPopup />
              </Suspense>
            }
          />
        )}
        {ENABLE_NOTE_RADAR && <Route path="/note-radar/import" element={<Suspense fallback={<RouteContentSpinner />}><NoteRadarImport /></Suspense>} />}
        {/* 코나미 커맨드 이스터에그 도착지. 서버가 이 경로를 실제 418 상태로 응답합니다 */}
        <Route path={TEAPOT_PATH} element={<TeapotPage />} />

        {/* ───────────────────────────────────────────────
         * 보호된 라우트 (로그인 필요)
         *
         * 🎓 이 구조를 읽는 법:
         * 1. ProtectedRoute: 로그인 확인 → 안 되면 /login으로
         * 2. ProtectedLayout: Header + Outlet 레이아웃
         * 3. 자식 Route들: Outlet 위치에 렌더링
         * ─────────────────────────────────────────────── */}
        <Route
          element={
            <ProtectedRoute>
              <ProtectedLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/" element={<Dashboard />} />
          <Route path="/dashboard" element={<Navigate to="/" replace />} />
          <Route path="/scores" element={<Scores />} />
          <Route path="/tier-table" element={<TierTable />} />
          <Route path="/tier-table/:level" element={<Navigate to="/tier-table" replace />} />
          <Route path="/import" element={<Navigate to="/import/csv" replace />} />
          <Route path="/import/csv" element={<CsvUpload />} />
          {ENABLE_LAYOUT_ANALYSIS && <Route path="/layout-analysis" element={<LayoutAnalysis />} />}
          {ENABLE_NOTE_RADAR && <Route path="/note-radar" element={<NoteRadarLayout />}>
            <Route index element={<NoteRadar />} />
            <Route path="categories/:category" element={<NoteRadarCategory />} />
            {ENABLE_NOTE_RADAR_GROWTH && <Route path="growth" element={<NoteRadarGrowth />} />}
            <Route path="goals" element={<NoteRadarGoals />} />
          </Route>}
          <Route path="/profile" element={<Profile />} />
          <Route
            path="/admin/tier-table"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <AdminTierTable />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/crawler"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <AdminCrawlerBudget />
              </ProtectedRoute>
            }
          />
        </Route>

        {/* 404: 정의되지 않은 경로 → 홈으로 조용히 보내지 않고 명시적으로 알립니다 */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </ErrorBoundary>
  );
}

function App() {
  /**
   * 앱 마운트 시 세션 복원
   * → 새로고침 후에도 로그인 상태를 유지합니다
   */
  useEffect(() => {
    const restoreSession = async () => {
      try {
        const user = await authApi.getCurrentUser();
        useAuthStore.getState().setUser(user);
      } catch {
        // 비로그인 상태 → user: null 유지
      } finally {
        useAuthStore.getState().setLoading(false);
      }
    };
    restoreSession();
  }, []);

  return (
    <Router>
      {/**
       * NavigationBridge — axios 인터셉터처럼 React 밖에서 실행되는 코드가
       * SPA 이동을 할 수 있도록 navigate 함수를 등록합니다 (401 → /login).
       * 반드시 <Router> 안에 있어야 합니다.
       */}
      <NavigationBridge />

      {/* 전역 로딩 오버레이 — isLoading이 true일 때만 렌더링됩니다 */}
      <GlobalLoadingOverlay />

      {/* 코나미 커맨드 이스터에그 — 어느 화면에서든 동작하도록 라우트 밖에 한 번만 둡니다 */}
      <KonamiEasterEgg />

      <Toaster
        position="top-right"
        toastOptions={{
          style: {
            background: '#0a0e1d',
            color: '#eceaf4',
            border: '1px solid rgba(236,234,244,.14)',
            borderRadius: '4px',
            fontSize: '13px',
          },
        }}
      />

      <AppRoutes />
    </Router>
  );
}

export default App;
