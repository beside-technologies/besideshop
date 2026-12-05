import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from './context/ThemeContext.tsx';
import { AuthProvider } from './context/AuthContext.tsx';
import { RequireAuth, RequireStaff } from './components/auth/RouteGuards.tsx';
import { PublicLayout } from './layouts/PublicLayout.tsx';
import { AppLayout } from './layouts/AppLayout.tsx';
import { AdminLayout } from './layouts/AdminLayout.tsx';
import { HomePage } from './pages/public/HomePage.tsx';
import {
  HowItWorksPage,
  PricingPage,
  FaqPage,
  ContactPage,
  LegalPage,
  NotFoundPage,
} from './pages/public/PublicPages.tsx';
import { SignInPage, VerifyCodePage, OnboardingPage } from './pages/app/AppAuthPages.tsx';
import {
  DashboardPage,
  RequestsRoutePage,
  NewRequestPage,
  RequestDetailRoutePage,
  OrdersPage,
  OrderDetailPage,
  PaymentsPage,
  MessagesPage,
  NotificationsPage,
  AccountPage,
  BusinessVerificationPage,
} from './pages/app/AppWorkspacePages.tsx';
import {
  AdminQueuePage,
  AdminRequestDetailPage,
  AdminOrdersPage,
  AdminOrderDetailPage,
  AdminPaymentsPage,
  AdminVerificationsPage,
  AdminSuppliersPage,
  AdminPricingPage,
  AdminStaffPage,
  AdminAuditLogPage,
} from './pages/admin/AdminPages.tsx';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
      refetchOnWindowFocus: false,
    },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              {/* Public Marketing & Legal Routes */}
              <Route element={<PublicLayout />}>
                <Route index element={<HomePage />} />
                <Route path="/how-it-works" element={<HowItWorksPage />} />
                <Route path="/pricing" element={<PricingPage />} />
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
                <Route index element={<AdminQueuePage />} />
                <Route path="requests/:reference" element={<AdminRequestDetailPage />} />
                <Route path="orders" element={<AdminOrdersPage />} />
                <Route path="orders/:reference" element={<AdminOrderDetailPage />} />
                <Route path="payments" element={<AdminPaymentsPage />} />
                <Route path="verifications" element={<AdminVerificationsPage />} />
                <Route path="suppliers" element={<AdminSuppliersPage />} />
                <Route path="pricing" element={<AdminPricingPage />} />
                <Route path="staff" element={<AdminStaffPage />} />
                <Route path="audit-log" element={<AdminAuditLogPage />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
