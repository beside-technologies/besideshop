import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from './context/ThemeContext.tsx';
import { AuthProvider } from './context/AuthContext.tsx';
import { RequireAuth, RequireStaff } from './components/auth/RouteGuards.tsx';
import { ErrorBoundary } from './components/ui/ErrorBoundary.tsx';
import { LoadingState } from './components/ui/StateBlock.tsx';
import { PublicLayout } from './layouts/PublicLayout.tsx';
import { HomePage } from './pages/public/HomePage.tsx';

function lazyNamed<T extends Record<string, React.ComponentType<any>>, K extends keyof T>(
  loader: () => Promise<T>,
  key: K
): React.LazyExoticComponent<T[K]> {
  return lazy(async () => {
    const mod = await loader();
    return { default: mod[key] };
  });
}

// Public secondary pages (code-split from landing page)
const loadPublicPages = () => import('./pages/public/PublicPages.tsx');
const HowItWorksPage = lazyNamed(loadPublicPages, 'HowItWorksPage');
const PricingPage = lazyNamed(loadPublicPages, 'PricingPage');
const FaqPage = lazyNamed(loadPublicPages, 'FaqPage');
const ContactPage = lazyNamed(loadPublicPages, 'ContactPage');
const LegalPage = lazyNamed(loadPublicPages, 'LegalPage');
const NotFoundPage = lazyNamed(loadPublicPages, 'NotFoundPage');
const TrackShipmentPage = lazyNamed(
  () => import('./pages/public/TrackShipmentPage.tsx'),
  'TrackShipmentPage'
);

// Customer Auth pages
const loadAuthPages = () => import('./pages/app/AppAuthPages.tsx');
const SignInPage = lazyNamed(loadAuthPages, 'SignInPage');
const VerifyCodePage = lazyNamed(loadAuthPages, 'VerifyCodePage');
const OnboardingPage = lazyNamed(loadAuthPages, 'OnboardingPage');

// Customer Portal layout & workspace pages
const AppLayout = lazyNamed(() => import('./layouts/AppLayout.tsx'), 'AppLayout');
const loadAppPages = () => import('./pages/app/AppWorkspacePages.tsx');
const DashboardPage = lazyNamed(loadAppPages, 'DashboardPage');
const RequestsRoutePage = lazyNamed(loadAppPages, 'RequestsRoutePage');
const NewRequestPage = lazyNamed(loadAppPages, 'NewRequestPage');
const RequestDetailRoutePage = lazyNamed(loadAppPages, 'RequestDetailRoutePage');
const OrdersPage = lazyNamed(loadAppPages, 'OrdersPage');
const OrderDetailPage = lazyNamed(loadAppPages, 'OrderDetailPage');
const PaymentsPage = lazyNamed(loadAppPages, 'PaymentsPage');
const MessagesPage = lazyNamed(loadAppPages, 'MessagesPage');
const NotificationsPage = lazyNamed(loadAppPages, 'NotificationsPage');
const AccountPage = lazyNamed(loadAppPages, 'AccountPage');
const BusinessVerificationPage = lazyNamed(loadAppPages, 'BusinessVerificationPage');
const AnalyticsPage = lazyNamed(loadAppPages, 'AnalyticsPage');

// Admin Operations layout & workspace pages
const AdminLayout = lazyNamed(() => import('./layouts/AdminLayout.tsx'), 'AdminLayout');
const loadAdminPages = () => import('./pages/admin/AdminPages.tsx');
const AdminOverviewPage = lazyNamed(loadAdminPages, 'AdminOverviewPage');
const AdminCrmPage = lazyNamed(loadAdminPages, 'AdminCrmPage');
const AdminPayoutsPage = lazyNamed(loadAdminPages, 'AdminPayoutsPage');
const AdminShipmentsPage = lazyNamed(loadAdminPages, 'AdminShipmentsPage');
const AdminLedgerPage = lazyNamed(loadAdminPages, 'AdminLedgerPage');
const AdminSecurityMfaPage = lazyNamed(loadAdminPages, 'AdminSecurityMfaPage');
const AdminQueuePage = lazyNamed(loadAdminPages, 'AdminQueuePage');
const AdminRequestDetailPage = lazyNamed(loadAdminPages, 'AdminRequestDetailPage');
const AdminOrdersPage = lazyNamed(loadAdminPages, 'AdminOrdersPage');
const AdminOrderDetailPage = lazyNamed(loadAdminPages, 'AdminOrderDetailPage');
const AdminPaymentsPage = lazyNamed(loadAdminPages, 'AdminPaymentsPage');
const AdminVerificationsPage = lazyNamed(loadAdminPages, 'AdminVerificationsPage');
const AdminSuppliersPage = lazyNamed(loadAdminPages, 'AdminSuppliersPage');
const AdminPricingPage = lazyNamed(loadAdminPages, 'AdminPricingPage');
const AdminStaffPage = lazyNamed(loadAdminPages, 'AdminStaffPage');
const AdminAuditLogPage = lazyNamed(loadAdminPages, 'AdminAuditLogPage');
const AdminAnalyticsPage = lazyNamed(loadAdminPages, 'AdminAnalyticsPage');
const AdminGuidePage = lazyNamed(loadAdminPages, 'AdminGuidePage');

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
      refetchOnWindowFocus: false,
    },
  },
});

const RouteFallback: React.FC = () => (
  <div className="min-h-[50vh] flex items-center justify-center p-6">
    <LoadingState label="Loading page..." />
  </div>
);

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <AuthProvider>
            <BrowserRouter>
              <Suspense fallback={<RouteFallback />}>
                <Routes>
                  {/* Public Marketing & Legal Routes */}
                  <Route element={<PublicLayout />}>
                    <Route index element={<HomePage />} />
                    <Route path="/how-it-works" element={<HowItWorksPage />} />
                    <Route path="/pricing" element={<PricingPage />} />
                    <Route path="/track" element={<TrackShipmentPage />} />
                    <Route path="/faq" element={<FaqPage />} />
                    <Route path="/contact" element={<ContactPage />} />
                    <Route path="/terms" element={<LegalPage policy="terms" />} />
                    <Route path="/privacy" element={<LegalPage policy="privacy" />} />
                    <Route path="/refund-policy" element={<LegalPage policy="refund" />} />
                    <Route path="*" element={<NotFoundPage />} />
                  </Route>

                  {/* Customer Auth Routes */}
                  <Route path="/app/sign-in" element={<SignInPage />} />
                  <Route path="/app/verify" element={<VerifyCodePage />} />
                  <Route
                    path="/app/onboarding"
                    element={
                      <RequireAuth allowIncompleteOnboarding>
                        <OnboardingPage />
                      </RequireAuth>
                    }
                  />

                  {/* Protected Customer Portal Routes */}
                  <Route
                    path="/app"
                    element={
                      <RequireAuth>
                        <AppLayout />
                      </RequireAuth>
                    }
                  >
                    <Route index element={<DashboardPage />} />
                    <Route path="requests" element={<RequestsRoutePage />} />
                    <Route path="requests/new" element={<NewRequestPage />} />
                    <Route path="requests/:reference" element={<RequestDetailRoutePage />} />
                    <Route path="orders" element={<OrdersPage />} />
                    <Route path="orders/:reference" element={<OrderDetailPage />} />
                    <Route path="analytics" element={<AnalyticsPage />} />
                    <Route path="payments" element={<PaymentsPage />} />
                    <Route path="messages" element={<MessagesPage />} />
                    <Route path="notifications" element={<NotificationsPage />} />
                    <Route path="account" element={<AccountPage />} />
                    <Route path="verification" element={<BusinessVerificationPage />} />
                  </Route>

                  {/* Protected Admin Operations Routes (Staff RBAC enforced) */}
                  <Route
                    path="/admin"
                    element={
                      <RequireStaff>
                        <AdminLayout />
                      </RequireStaff>
                    }
                  >
                    <Route index element={<AdminOverviewPage />} />
                    <Route path="crm" element={<AdminCrmPage />} />
                    <Route path="requests" element={<AdminQueuePage />} />
                    <Route path="requests/:reference" element={<AdminRequestDetailPage />} />
                    <Route path="orders" element={<AdminOrdersPage />} />
                    <Route path="orders/:reference" element={<AdminOrderDetailPage />} />
                    <Route path="shipments" element={<AdminShipmentsPage />} />
                    <Route path="analytics" element={<AdminAnalyticsPage />} />
                    <Route path="payments" element={<AdminPaymentsPage />} />
                    <Route path="payouts" element={<AdminPayoutsPage />} />
                    <Route path="ledger" element={<AdminLedgerPage />} />
                    <Route path="verifications" element={<AdminVerificationsPage />} />
                    <Route path="suppliers" element={<AdminSuppliersPage />} />
                    <Route path="pricing" element={<AdminPricingPage />} />
                    <Route path="staff" element={<AdminStaffPage />} />
                    <Route path="audit-log" element={<AdminAuditLogPage />} />
                    <Route path="security" element={<AdminSecurityMfaPage />} />
                    <Route path="guide" element={<AdminGuidePage />} />
                  </Route>
                </Routes>
              </Suspense>
            </BrowserRouter>
          </AuthProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
