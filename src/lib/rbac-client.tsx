"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useUser } from "@clerk/nextjs";
import { getMyPermissionsAction } from "@/actions/auth";
import {
  getPermissions,
  resolveClientRole,
  type UserPermissions,
  type UserRole,
} from "@/lib/rbac-shared";
import {
  setDemoMode,
  setDemoRole as setStoreDemoRole,
  getDemoRole as getStoreDemoRole,
  resetDemoStore,
  type DemoRole,
} from "@/lib/demo-store";
import { DEMO_USER_ID } from "@/lib/demo-data";

interface RbacContextValue {
  role: UserRole | null;
  permissions: UserPermissions;
  isLoading: boolean;
  isSignedIn: boolean;
  isDemo: boolean;
  demoRole: DemoRole;
  setDemoRole: (role: DemoRole) => void;
  resetDemoData: () => void;
  userId: string | null;
  firstName: string | null;
}

const defaultPermissions = getPermissions(null);

const RbacContext = createContext<RbacContextValue>({
  role: null,
  permissions: defaultPermissions,
  isLoading: true,
  isSignedIn: false,
  isDemo: false,
  demoRole: "admin",
  setDemoRole: () => {},
  resetDemoData: () => {},
  userId: null,
  firstName: null,
});

/**
 * Provides resolved RBAC role and permission flags to all client components.
 * - When signed out: activates in-RAM Demo Mode (zero backend/DB calls) with switchable roles (excluding super_admin).
 * - When signed in: inspects Clerk `user.publicMetadata.role` and verifies against the server via `getMyPermissionsAction`.
 */
export function RbacProvider({ children }: { children: ReactNode }) {
  const { user, isLoaded, isSignedIn } = useUser();
  const [serverPerms, setServerPerms] = useState<{
    userId: string;
    permissions: UserPermissions;
  } | null>(null);
  const [fetchingServer, setFetchingServer] = useState(false);
  const [demoRole, setDemoRoleState] = useState<DemoRole>(() =>
    getStoreDemoRole(),
  );

  const handleSetDemoRole = useCallback((nextRole: DemoRole) => {
    setStoreDemoRole(nextRole);
    setDemoRoleState(nextRole);
  }, []);

  const handleResetDemoData = useCallback(() => {
    resetDemoStore();
  }, []);

  const clientRole = useMemo(() => {
    if (!isLoaded || !isSignedIn || !user) return null;
    return resolveClientRole(
      user.publicMetadata as Record<string, unknown> | undefined,
      user.id
    );
  }, [isLoaded, isSignedIn, user]);

  useEffect(() => {
    let cancelled = false;

    if (!isLoaded) return;

    if (!isSignedIn || !user?.id) {
      setDemoMode(true);
      setServerPerms(null);
      setFetchingServer(false);
      return;
    }

    setDemoMode(false);
    setFetchingServer(true);
    getMyPermissionsAction()
      .then((res) => {
        if (!cancelled && res.success && res.data) {
          setServerPerms({
            userId: user.id,
            permissions: res.data,
          });
        }
      })
      .finally(() => {
        if (!cancelled) {
          setFetchingServer(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isLoaded, isSignedIn, user?.id]);

  const value = useMemo<RbacContextValue>(() => {
    if (!isLoaded) {
      return {
        role: null,
        permissions: defaultPermissions,
        isLoading: true,
        isSignedIn: false,
        isDemo: false,
        demoRole,
        setDemoRole: handleSetDemoRole,
        resetDemoData: handleResetDemoData,
        userId: null,
        firstName: null,
      };
    }

    if (!isSignedIn || !user) {
      // Ensure demo flag is set synchronously before any child page fires fetches
      setDemoMode(true);
      setStoreDemoRole(demoRole);
      const demoPerms = getPermissions(demoRole);
      return {
        role: demoRole,
        permissions: demoPerms,
        isLoading: false,
        isSignedIn: false,
        isDemo: true,
        demoRole,
        setDemoRole: handleSetDemoRole,
        resetDemoData: handleResetDemoData,
        userId: DEMO_USER_ID,
        firstName: "Guest",
      };
    }

    setDemoMode(false);

    const activeServerPerms =
      serverPerms?.userId === user.id ? serverPerms.permissions : null;

    // Prefer server-verified permissions (catches SUPER_ADMIN_CLERK_ID from .env).
    // Fall back to optimistic client publicMetadata role while server verification completes.
    const resolvedPermissions =
      activeServerPerms ?? getPermissions(clientRole);

    // Stay in loading state while server confirmation is pending and no client role was resolved yet,
    // preventing premature redirects for SuperAdmin whose clerkId lives only in server `.env`.
    const stillResolving =
      fetchingServer && !activeServerPerms && clientRole === null;

    return {
      role: resolvedPermissions.role,
      permissions: resolvedPermissions,
      isLoading: stillResolving,
      isSignedIn: true,
      isDemo: false,
      demoRole,
      setDemoRole: handleSetDemoRole,
      resetDemoData: handleResetDemoData,
      userId: user.id,
      firstName: user.firstName,
    };
  }, [
    isLoaded,
    isSignedIn,
    user,
    serverPerms,
    clientRole,
    fetchingServer,
    demoRole,
    handleSetDemoRole,
    handleResetDemoData,
  ]);

  return <RbacContext.Provider value={value}>{children}</RbacContext.Provider>;
}

/**
 * Client hook to access the current user's resolved role and permissions.
 */
export function usePermissions(): RbacContextValue {
  return useContext(RbacContext);
}
