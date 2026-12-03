import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { Brand, StoreAccount, StaffPermission } from '@/types/pos';
import { db, seedDevCoreData } from '@/db/posDb';
import { usePosStore } from './usePosStore';
import { verifyPassword } from '@/utils/cryptoUtils';

interface BrandAuthState {
  isAuthenticated: boolean;
  currentBrand: Brand | null;
  currentAccount: StoreAccount | null;
  currentRole: 'STORE_ADMIN' | 'STORE_STAFF' | 'SUPER_ADMIN' | null;
  permissions: StaffPermission[];
  isLoading: boolean;
  loginError: string | null;

  login: (
    username: string,
    password: string,
    options?: {
      storeSlug?: string;
      roleIntent?: 'ADMIN' | 'STAFF';
      rememberMe?: boolean;
    }
  ) => Promise<{ success: boolean; redirectUrl?: string; role?: string; error?: string }>;
  logout: () => void;
  checkSession: () => Promise<void>;
  switchToRole: (role: 'STORE_ADMIN' | 'STORE_STAFF') => Promise<void>;
  hasPermission: (permission: StaffPermission) => boolean;
}

export const useBrandAuthStore = create<BrandAuthState>()(
  persist(
    (set, get) => ({
      isAuthenticated: false,
      currentBrand: null,
      currentAccount: null,
      currentRole: null,
      permissions: [],
      isLoading: false,
      loginError: null,

      login: async (
        username: string,
        password: string,
        options?: {
          storeSlug?: string;
          roleIntent?: 'ADMIN' | 'STAFF';
          rememberMe?: boolean;
        }
      ) => {
        set({ isLoading: true, loginError: null });
        try {
        const trimmedUser = username.trim().toLowerCase();
        const trimmedPass = password.trim();

        if (!trimmedUser || !trimmedPass) {
          const err = 'Please enter both username and password.';
          set({ isLoading: false, loginError: err });
          return { success: false, error: err };
        }

        // 1. Check Platform Developer / Super Admin credentials
        if (trimmedUser === 'devcore') {
          await seedDevCoreData().catch(() => {});
          const devUser = await db.dev_core_users.where('username').equalsIgnoreCase('devcore').first().catch(() => null);
          if (devUser) {
            const isValid = await verifyPassword(trimmedPass, devUser.passwordHash, devUser.salt);
            if (isValid) {
              set({
                isAuthenticated: true,
                currentRole: 'SUPER_ADMIN',
                permissions: ['all'],
                isLoading: false,
                loginError: null,
              });
              return { success: true, redirectUrl: '/devcore', role: 'SUPER_ADMIN' };
            }
          }
        }

        // 2. Server-side Supabase + Cookie authentication when storeSlug is provided
        if (options?.storeSlug && typeof window !== 'undefined') {
          try {
            const apiRes = await fetch('/api/store/login', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                storeSlug: options.storeSlug,
                identifier: trimmedUser,
                secret: trimmedPass,
                roleIntent: options.roleIntent || 'STAFF',
                rememberMe: options.rememberMe ?? true,
              }),
            });
            const apiData = await apiRes.json().catch(() => null);

            if (apiRes.ok && apiData?.success && apiData?.session) {
              const s = apiData.session;
              const hydratedBrand: Brand = {
                id: s.businessId || s.storeSlug,
                brandId: s.storeSlug,
                brandName: s.storeName,
                ownerName: s.name,
                username: s.username,
                email: s.username,
                phone: '',
                businessCategory: 'Supermarket',
                planTier: 'Starter',
                outletCount: 1,
                terminalCount: 1,
                currency: s.currency || '₹',
                taxRateDefault: 5,
                passwordHash: '',
                status: 'ACTIVE',
                createdAt: s.authenticatedAt || new Date().toISOString(),
              };
              const hydratedAcc: StoreAccount = {
                id: s.accountId,
                storeId: s.storeSlug,
                username: s.username,
                name: s.name,
                passwordHash: '',
                role: s.role,
                permissions: s.permissions || ['pos_billing'],
                isActive: true,
                createdAt: s.authenticatedAt || new Date().toISOString(),
              };

              usePosStore.getState().setActiveBrand(s.storeSlug, s.storeName);
              usePosStore.getState().setCashier({
                id: s.accountId,
                name: s.name,
                role: s.role === 'STORE_ADMIN' || s.role === 'SUPER_ADMIN' ? 'ADMIN' : 'STAFF',
              });

              set({
                isAuthenticated: true,
                currentAccount: hydratedAcc,
                currentBrand: hydratedBrand,
                currentRole: s.role,
                permissions: s.permissions || ['pos_billing'],
                isLoading: false,
                loginError: null,
              });

              return {
                success: true,
                redirectUrl: apiData.redirectUrl || (s.role === 'STORE_ADMIN' ? `/shop/${s.storeSlug}/admin` : '/pos/register'),
                role: s.role,
              };
            }

            if (apiRes.status === 401 && apiData?.error && !String(apiData.error).includes('not found')) {
              set({ isLoading: false, loginError: apiData.error });
              return { success: false, error: apiData.error };
            }
          } catch {
            // Fall through to local offline Dexie store authentication
          }
        }

        // 3. Fallback: Check local Dexie accounts table (offline POS mode)
        const account = await db.accounts
          .where('username')
          .equalsIgnoreCase(trimmedUser)
          .first()
          .catch(() => null);

        if (account) {
          if (account.passwordHash !== trimmedPass) {
            const err = 'Invalid password for account ' + account.username;
            set({ isLoading: false, loginError: err });
            return { success: false, error: err };
          }

          if (!account.isActive) {
            const err = 'This account has been deactivated. Please contact store management.';
            set({ isLoading: false, loginError: err });
            return { success: false, error: err };
          }

          // Fetch matching brand / store
          const store = await db.brands
            .where('brandId')
            .equals(account.storeId)
            .first()
            .catch(() => null);

          const storeSlug = account.storeId;
          usePosStore.getState().setActiveBrand(storeSlug, store?.brandName || 'Oursell Demo Store');
          usePosStore.getState().setCashier({
            id: account.id,
            name: account.name,
            role: account.role === 'STORE_ADMIN' ? 'ADMIN' : 'STAFF',
          });

          set({
            isAuthenticated: true,
            currentAccount: account,
            currentBrand: store || null,
            currentRole: account.role,
            permissions: account.permissions || [],
            isLoading: false,
            loginError: null,
          });

          // Role-based redirection per Master Specification:
          // Store Admin -> /shop/[storeSlug]/admin
          // Store Staff -> /pos/register (original POS system)
          const redirectUrl =
            account.role === 'STORE_ADMIN'
              ? `/shop/${storeSlug}/admin`
              : `/pos/register`;

          if (typeof window !== 'undefined') {
            await fetch('/api/store/login', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                storeSlug,
                rememberMe: options?.rememberMe ?? true,
                localFallback: true,
                localSession: {
                  storeSlug,
                  storeName: store?.brandName || 'Oursell Demo Store',
                  accountId: account.id,
                  name: account.name,
                  username: account.username,
                  role: account.role,
                  permissions: account.permissions || [],
                  currency: store?.currency || '₹',
                },
              }),
            }).catch(() => {});
          }

          return { success: true, redirectUrl, role: account.role };
        }

        // 3. Check brand applications status
        const app = await db.brand_applications
          .where('requestedUsername')
          .equalsIgnoreCase(trimmedUser)
          .first()
          .catch(() => null);

        if (app && app.status === 'PENDING') {
          const err = 'Your brand application is currently under review by Dev Core.';
          set({ isLoading: false, loginError: err });
          return { success: false, error: err };
        }

        if (app && app.status === 'REJECTED') {
          const err = `Your registration was not approved. ${app.rejectionReason ? `Reason: ${app.rejectionReason}` : 'Contact support.'}`;
          set({ isLoading: false, loginError: err });
          return { success: false, error: err };
        }

        // 4. Check active brands table (e.g. centralmart, oursell)
        const brand = await db.brands
          .where('username')
          .equalsIgnoreCase(trimmedUser)
          .first()
          .catch(() => null);

        if (!brand || brand.passwordHash !== trimmedPass) {
          const err = 'Invalid brand username or password.';
          set({ isLoading: false, loginError: err });
          return { success: false, error: err };
        }

        if (brand.status === 'SUSPENDED') {
          const err = 'Your brand account is currently suspended. Contact Dev Core administration.';
          set({ isLoading: false, loginError: err });
          return { success: false, error: err };
        }

        // Brand owner defaults to STORE_ADMIN
        usePosStore.getState().setActiveBrand(brand.brandId, brand.brandName);
        set({
          isAuthenticated: true,
          currentBrand: brand,
          currentAccount: {
            id: `owner-${brand.id}`,
            storeId: brand.brandId,
            username: brand.username,
            name: brand.ownerName,
            passwordHash: brand.passwordHash,
            role: 'STORE_ADMIN',
            permissions: ['all'],
            isActive: true,
            createdAt: brand.createdAt,
          },
          currentRole: 'STORE_ADMIN',
          permissions: ['all'],
          isLoading: false,
          loginError: null,
        });

        const redirectUrl = `/shop/${brand.brandId}/admin`;
        if (typeof window !== 'undefined') {
          await fetch('/api/store/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              storeSlug: brand.brandId,
              rememberMe: options?.rememberMe ?? true,
              localFallback: true,
              localSession: {
                storeSlug: brand.brandId,
                storeName: brand.brandName,
                accountId: `owner-${brand.id}`,
                name: brand.ownerName,
                username: brand.username,
                role: 'STORE_ADMIN',
                permissions: ['all'],
                currency: brand.currency || '₹',
              },
            }),
          }).catch(() => {});
        }
        return { success: true, redirectUrl, role: 'STORE_ADMIN' };
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Authentication failed. Please try again.';
          set({ isLoading: false, loginError: msg });
          return { success: false, error: msg };
        } finally {
          set({ isLoading: false });
        }
      },

      logout: () => {
        if (typeof window !== 'undefined') {
          fetch('/api/store/logout', { method: 'POST' }).catch(() => {});
        }
        set({
          isAuthenticated: false,
          currentBrand: null,
          currentAccount: null,
          currentRole: null,
          permissions: [],
        });
        usePosStore.getState().setCashier({
          id: 'staff-guest',
          name: 'Store Associate',
          role: 'STAFF',
        });
      },

      checkSession: async () => {
        if (typeof window !== 'undefined') {
          try {
            const res = await fetch('/api/store/session', { cache: 'no-store' });
            if (res.ok) {
              const data = await res.json();
              if (data?.authenticated && data?.session) {
                const s = data.session;
                usePosStore.getState().setActiveBrand(s.storeSlug, s.storeName);
                usePosStore.getState().setCashier({
                  id: s.accountId,
                  name: s.name,
                  role: s.role === 'STORE_ADMIN' || s.role === 'SUPER_ADMIN' ? 'ADMIN' : 'STAFF',
                });
                set((prev) => ({
                  isAuthenticated: true,
                  currentRole: s.role,
                  permissions: s.permissions || prev.permissions,
                  currentBrand: prev.currentBrand?.brandId === s.storeSlug
                    ? prev.currentBrand
                    : {
                        id: s.businessId || s.storeSlug,
                        brandId: s.storeSlug,
                        brandName: s.storeName,
                        ownerName: s.name,
                        username: s.username,
                        email: s.username,
                        phone: '',
                        businessCategory: 'Supermarket',
                        planTier: 'Starter',
                        outletCount: 1,
                        terminalCount: 1,
                        currency: s.currency || '₹',
                        taxRateDefault: 5,
                        passwordHash: '',
                        status: 'ACTIVE',
                        createdAt: s.authenticatedAt || new Date().toISOString(),
                      },
                  currentAccount: (prev.currentAccount?.id === s.accountId
                    ? { ...prev.currentAccount, role: s.role, permissions: s.permissions || [] }
                    : {
                        id: s.accountId,
                        storeId: s.storeSlug,
                        username: s.username,
                        name: s.name,
                        passwordHash: '',
                        role: s.role,
                        permissions: s.permissions || [],
                        isActive: true,
                        createdAt: s.authenticatedAt || new Date().toISOString(),
                      }) as StoreAccount,
                }));
                return;
              }
            }
          } catch {
            // Fall back to persisted client state if offline
          }
        }
        const state = get();
        if (state.isAuthenticated && state.currentBrand && state.currentAccount) {
          usePosStore.getState().setActiveBrand(state.currentBrand.brandId, state.currentBrand.brandName);
          usePosStore.getState().setCashier({
            id: state.currentAccount.id,
            name: state.currentAccount.name,
            role:
              state.currentRole === 'STORE_ADMIN' || state.currentRole === 'SUPER_ADMIN'
                ? 'ADMIN'
                : 'STAFF',
          });

          // Re-sync server session cookie & auto-create store in Supabase if missing
          if (typeof window !== 'undefined') {
            try {
              await fetch('/api/store/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  storeSlug: state.currentBrand.brandId,
                  rememberMe: true,
                  localFallback: true,
                  localSession: {
                    storeSlug: state.currentBrand.brandId,
                    storeName: state.currentBrand.brandName,
                    businessCategory: state.currentBrand.businessCategory || 'Supermarket',
                    planId: state.currentBrand.planTier || 'starter',
                    accountId: state.currentAccount.id,
                    name: state.currentAccount.name,
                    username: state.currentAccount.username,
                    email: state.currentBrand.email || state.currentAccount.username,
                    role: state.currentRole || state.currentAccount.role || 'STORE_ADMIN',
                    permissions: state.permissions?.length
                      ? state.permissions
                      : state.currentAccount.permissions || ['all'],
                    currency: state.currentBrand.currency || '₹',
                  },
                }),
              });
            } catch {
              // Offline mode: keep local client session
            }
          }
        } else {
          // If unauthenticated or fresh session, reset store auth cleanly (do not auto-inject mock stores)
          usePosStore.getState().setActiveBrand('', '');
          usePosStore.getState().setCashier({
            id: 'staff-guest',
            name: 'Store Associate',
            role: 'STAFF',
          });
          set({
            isAuthenticated: false,
            currentBrand: null,
            currentAccount: null,
            currentRole: null,
            permissions: [],
          });
        }
      },

      switchToRole: async (targetRole: 'STORE_ADMIN' | 'STORE_STAFF') => {
        const state = get();
        const brandId = state.currentBrand?.brandId || 'oursell';

        if (targetRole === 'STORE_ADMIN') {
          let adminAcc = await db.accounts
            .where('storeId')
            .equals(brandId)
            .and((a) => a.role === 'STORE_ADMIN')
            .first()
            .catch(() => null);

          if (!adminAcc) {
            adminAcc = await db.accounts.where('username').equals('oursell@admin').first().catch(() => null);
          }

          if (adminAcc) {
            set({
              isAuthenticated: true,
              currentAccount: adminAcc,
              currentRole: 'STORE_ADMIN',
              permissions: ['all'],
            });
            usePosStore.getState().setCashier({
              id: adminAcc.id,
              name: adminAcc.name,
              role: 'ADMIN',
            });
          } else {
            set({
              isAuthenticated: true,
              currentRole: 'STORE_ADMIN',
              permissions: ['all'],
            });
            usePosStore.getState().setCashier({
              id: 'admin-fallback',
              name: 'Store Administrator',
              role: 'ADMIN',
            });
          }
        } else {
          let staffAcc = await db.accounts
            .where('storeId')
            .equals(brandId)
            .and((a) => a.role === 'STORE_STAFF')
            .first()
            .catch(() => null);

          if (!staffAcc) {
            staffAcc = await db.accounts.where('username').equals('oursell@staff').first().catch(() => null);
          }

          const staffPerms: StaffPermission[] = ['pos_billing', 'customer_manage', 'invoice_print'];
          if (staffAcc) {
            set({
              isAuthenticated: true,
              currentAccount: staffAcc,
              currentRole: 'STORE_STAFF',
              permissions: staffAcc.permissions || staffPerms,
            });
            usePosStore.getState().setCashier({
              id: staffAcc.id,
              name: staffAcc.name,
              role: 'STAFF',
            });
          } else {
            set({
              isAuthenticated: true,
              currentRole: 'STORE_STAFF',
              permissions: staffPerms,
            });
            usePosStore.getState().setCashier({
              id: 'staff-fallback',
              name: 'Store Cashier (Staff)',
              role: 'STAFF',
            });
          }
        }
      },

      hasPermission: (permission: StaffPermission) => {
        const { currentRole, permissions } = get();
        if (currentRole === 'SUPER_ADMIN' || currentRole === 'STORE_ADMIN') return true;
        if (permissions.includes('all')) return true;
        return permissions.includes(permission);
      },
    }),
    {
      name: 'oursell_brand_auth',
      partialize: (state) => ({
        isAuthenticated: state.isAuthenticated,
        currentBrand: state.currentBrand,
        currentAccount: state.currentAccount,
        currentRole: state.currentRole,
        permissions: state.permissions,
      }),
    }
  )
);
