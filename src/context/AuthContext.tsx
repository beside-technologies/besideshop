import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase.ts';
import type { OrganizationRow, ProfileRow, StaffRole, StaffRow } from '../lib/database.types.ts';
import { clearPendingOtpEmail } from '../lib/authValidation.ts';

interface AuthContextValue {
  configured: boolean;
  isLoading: boolean;
  session: Session | null;
  user: User | null;
  profile: ProfileRow | null;
  organization: OrganizationRow | null;
  staffMember: StaffRow | null;
  staffRole: StaffRole | null;
  isStaff: boolean;
  needsOnboarding: boolean;
  authError: string | null;
  refreshAccountData: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const configured = isSupabaseConfigured();
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(!configured);
  const [accountLoadedForUserId, setAccountLoadedForUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [organization, setOrganization] = useState<OrganizationRow | null>(null);
  const [staffMember, setStaffMember] = useState<StaffRow | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const user = session?.user ?? null;

  const loadAccountData = useCallback(async (userId: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setAuthError(null);

    try {
      const [profileRes, orgRes, staffRes] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
        supabase
          .from('organizations')
          .select('*')
          .eq('owner_user_id', userId)
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle(),
        supabase
          .from('staff')
          .select('*')
          .eq('user_id', userId)
          .eq('is_active', true)
          .maybeSingle(),
      ]);

      if (profileRes.error) {
        setAuthError(profileRes.error.message);
      } else {
        setProfile((profileRes.data as ProfileRow | null) ?? null);
      }

      if (!orgRes.error) {
        setOrganization((orgRes.data as OrganizationRow | null) ?? null);
      }

      if (!staffRes.error) {
        setStaffMember((staffRes.data as StaffRow | null) ?? null);
      } else {
        setStaffMember(null);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to load account details.');
    } finally {
      setAccountLoadedForUserId(userId);
    }
  }, []);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setSessionLoaded(true);
      return;
    }

    let active = true;

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setAuthError(error.message);
        }
        setSession(data.session ?? null);
        setSessionLoaded(true);
      })
      .catch((err) => {
        if (!active) return;
        setAuthError(err instanceof Error ? err.message : 'Failed to check active session.');
        setSessionLoaded(true);
      });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession ?? null);
      setSessionLoaded(true);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!sessionLoaded) return;

    if (!user) {
      setProfile(null);
      setOrganization(null);
      setStaffMember(null);
      setAccountLoadedForUserId(null);
      setAuthError(null);
      return;
    }

    void loadAccountData(user.id);
  }, [sessionLoaded, user, loadAccountData]);

  const refreshAccountData = useCallback(async () => {
    if (!user) return;
    await loadAccountData(user.id);
  }, [user, loadAccountData]);

  const signOut = useCallback(async () => {
    const supabase = getSupabaseClient();
    clearPendingOtpEmail();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setProfile(null);
    setOrganization(null);
    setStaffMember(null);
    setAccountLoadedForUserId(null);
  }, []);

  const isLoading = !sessionLoaded || (Boolean(user) && accountLoadedForUserId !== user?.id);
  const staffRole: StaffRole | null = staffMember?.is_active ? staffMember.role : null;
  const isStaff = staffRole !== null;
  // Only compulsory onboarding completion gates entry; optional profile details can be skipped and completed later in /app/account.
  const needsOnboarding = Boolean(
    user && accountLoadedForUserId === user.id && !profile?.onboarding_completed_at
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      configured,
      isLoading,
      session,
      user,
      profile,
      organization,
      staffMember,
      staffRole,
      isStaff,
      needsOnboarding,
      authError,
      refreshAccountData,
      signOut,
    }),
    [
      configured,
      isLoading,
      session,
      user,
      profile,
      organization,
      staffMember,
      staffRole,
      isStaff,
      needsOnboarding,
      authError,
      refreshAccountData,
      signOut,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
