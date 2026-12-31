import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '../lib/firebase';
import { emailToAdminId, todayISO } from '../lib/format';
import { buildDefaultSettings, DEFAULT_CATEGORIES } from '../lib/defaults';
import { logAuditEvent } from '../lib/audit';
import { reconcilePublicData } from '../lib/publicSync';
import {
  findUnlinkedIuranTransactions,
  syncUnlinkedIuranTransactions,
} from '../lib/iuranSync';
import type {
  Administrator,
  AppSettings,
  AuditLogRecord,
  BackupRecord,
  BalanceAdjustment,
  Category,
  DueRecord,
  MemberRecord,
  PaymentRecord,
  TransactionRecord,
} from '../types';

type AuthStatus = 'loading' | 'signed_out' | 'unauthorized' | 'authorized';

interface FinancialSummary {
  initialBalance: number;
  totalIncome: number;
  totalExpense: number;
  totalDuesIncome: number;
  currentBalance: number;
  transactionCount: number;
  activeMemberCount: number;
  totalMemberCount: number;
  monthlyIncome: number;
  monthlyExpense: number;
}

interface AppContextValue {
  user: User | null;
  authStatus: AuthStatus;
  authError: string | null;
  adminProfile: Administrator | null;
  canWrite: boolean;
  isSuperAdmin: boolean;
  dataLoading: boolean;
  settings: AppSettings;
  categories: Category[];
  transactions: TransactionRecord[];
  members: MemberRecord[];
  dues: DueRecord[];
  payments: PaymentRecord[];
  administrators: Administrator[];
  balanceAdjustments: BalanceAdjustment[];
  auditLogs: AuditLogRecord[];
  backups: BackupRecord[];
  summary: FinancialSummary;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

const FALLBACK_SETTINGS: AppSettings = {
  ...buildDefaultSettings(BOOTSTRAPPED_ADMIN_EMAIL),
  updatedAt: null,
};

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus>('loading');
  const [authError, setAuthError] = useState<string | null>(null);
  const [adminProfile, setAdminProfile] = useState<Administrator | null>(null);
  const [dataLoading, setDataLoading] = useState(true);

  const [settings, setSettings] = useState<AppSettings>(FALLBACK_SETTINGS);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [dues, setDues] = useState<DueRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [administrators, setAdministrators] = useState<Administrator[]>([]);
  const [balanceAdjustments, setBalanceAdjustments] = useState<BalanceAdjustment[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [backups, setBackups] = useState<BackupRecord[]>([]);

  const loginLoggedForUid = useRef<string | null>(null);

  // Test Firestore connectivity once at startup
  useEffect(() => {
    void testConnection();
  }, []);

  // Bootstrap minimal structural docs (settings & categories ONLY — no fake transactions)
  const ensureBootstrapData = useCallback(async (firebaseUser: User, isBootstrapped: boolean) => {
    const email = (firebaseUser.email || '').toLowerCase();
    const displayName = firebaseUser.displayName || email;
    const adminId = emailToAdminId(email);
    const adminRef = doc(db, 'administrators', adminId);

    try {
      const adminSnap = await getDoc(adminRef);
      let resolvedProfile: Administrator | null = null;

      if (adminSnap.exists()) {
        const data = adminSnap.data() as Omit<Administrator, 'id'>;
        if (!data.active) {
          setAdminProfile(null);
          setAuthStatus('unauthorized');
          setAuthError('Akun administrator Anda saat ini sedang dinonaktifkan oleh Super Admin.');
          return;
        }
        resolvedProfile = { id: adminSnap.id, ...data };
        // Sync latest Google photoURL / displayName silently if changed
        if (
          (firebaseUser.photoURL && firebaseUser.photoURL !== data.photoURL) ||
          (firebaseUser.displayName && firebaseUser.displayName !== data.name)
        ) {
          await updateDoc(adminRef, {
            name: (firebaseUser.displayName || data.name).slice(0, 120),
            photoURL: (firebaseUser.photoURL || data.photoURL || '').slice(0, 500),
            updatedAt: serverTimestamp(),
          });
        }
      } else if (isBootstrapped) {
        const initialAdmin = {
          email,
          name: displayName.slice(0, 120),
          role: 'super_admin' as const,
          active: true,
          photoURL: (firebaseUser.photoURL || '').slice(0, 500),
          notes: 'Administrator utama (bootstrapped).',
          createdBy: email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(adminRef, initialAdmin);
        resolvedProfile = { id: adminId, ...initialAdmin, createdAt: null, updatedAt: null };
      } else {
        setAdminProfile(null);
        setAuthStatus('unauthorized');
        setAuthError(
          `Email ${email} belum terdaftar sebagai administrator REMAKO DABORIBO. Hubungi Super Admin untuk meminta akses.`
        );
        return;
      }

      // Ensure settings/app exists for bootstrapped super admin
      if (isBootstrapped || resolvedProfile.role === 'super_admin') {
        const settingsRef = doc(db, 'settings', 'app');
        const settingsSnap = await getDoc(settingsRef);
        if (!settingsSnap.exists()) {
          await setDoc(settingsRef, {
            ...buildDefaultSettings(email),
            updatedAt: serverTimestamp(),
          });
        }

        // Seed standard category configuration docs ONLY if missing (never transactions)
        const catCheck = await getDoc(doc(db, 'categories', 'cat_iuran_anggota'));
        if (!catCheck.exists()) {
          const batch = writeBatch(db);
          for (const cat of DEFAULT_CATEGORIES) {
            batch.set(doc(db, 'categories', cat.id), {
              name: cat.name,
              type: cat.type,
              description: cat.description,
              active: true,
              isSystem: cat.isSystem,
              createdBy: email,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        }
      }

      setAdminProfile(resolvedProfile);
      setAuthError(null);
      setAuthStatus('authorized');

      if (loginLoggedForUid.current !== firebaseUser.uid) {
        loginLoggedForUid.current = firebaseUser.uid;
        void logAuditEvent({
          action: 'LOGIN',
          entityType: 'session',
          entityId: adminId,
          summary: `${displayName} (${email}) masuk ke sistem.`,
          adminName: displayName,
        });
      }
    } catch (error) {
      console.error('Bootstrap/auth verification failed:', error);
      setAdminProfile(null);
      setAuthStatus('unauthorized');
      setAuthError(
        `Tidak dapat memverifikasi hak akses untuk ${email}. Pastikan akun sudah terdaftar sebagai administrator aktif.`
      );
    }
  }, []);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        setAdminProfile(null);
        setAuthStatus('signed_out');
        setAuthError(null);
        setDataLoading(false);
        loginLoggedForUid.current = null;
        // Clear cached records on logout
        setTransactions([]);
        setMembers([]);
        setDues([]);
        setPayments([]);
        setCategories([]);
        setAdministrators([]);
        setBalanceAdjustments([]);
        setAuditLogs([]);
        setBackups([]);
        return;
      }

      if (!firebaseUser.email || !firebaseUser.emailVerified) {
        setAdminProfile(null);
        setAuthStatus('unauthorized');
        setAuthError('Akun Google Anda harus memiliki alamat email yang terverifikasi.');
        setDataLoading(false);
        return;
      }

      setAuthStatus('loading');
      setDataLoading(true);
      const isBootstrapped = firebaseUser.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
      await ensureBootstrapData(firebaseUser, isBootstrapped);
    });
    return unsubscribe;
  }, [ensureBootstrapData]);

  // Realtime Firestore listeners (strictly gated on authorized status)
  useEffect(() => {
    if (authStatus !== 'authorized' || !user) return;

    const loadedFlags = {
      settings: false,
      categories: false,
      transactions: false,
    };
    const markReady = (key: keyof typeof loadedFlags) => {
      loadedFlags[key] = true;
      if (loadedFlags.settings && loadedFlags.categories && loadedFlags.transactions) {
        setDataLoading(false);
      }
    };

    const unsubscribers: Array<() => void> = [];

    // Settings
    unsubscribers.push(
      onSnapshot(
        doc(db, 'settings', 'app'),
        (snap) => {
          if (snap.exists()) {
            setSettings({ ...FALLBACK_SETTINGS, ...(snap.data() as Partial<AppSettings>) });
          }
          markReady('settings');
        },
        (error) => {
          markReady('settings');
          handleFirestoreError(error, OperationType.GET, 'settings/app');
        }
      )
    );

    // Categories
    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'categories'), orderBy('name', 'asc'), limit(100)),
        (snap) => {
          setCategories(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Category, 'id'>) })));
          markReady('categories');
        },
        (error) => {
          markReady('categories');
          handleFirestoreError(error, OperationType.LIST, 'categories');
        }
      )
    );

    // Transactions
    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'transactions'), orderBy('date', 'desc'), limit(500)),
        (snap) => {
          setTransactions(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TransactionRecord, 'id'>) }))
          );
          markReady('transactions');
        },
        (error) => {
          markReady('transactions');
          handleFirestoreError(error, OperationType.LIST, 'transactions');
        }
      )
    );

    // Members
    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'members'), orderBy('fullName', 'asc'), limit(500)),
        (snap) => {
          setMembers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MemberRecord, 'id'>) })));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'members')
      )
    );

    // Dues
    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'dues'), orderBy('period', 'desc'), limit(200)),
        (snap) => {
          setDues(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DueRecord, 'id'>) })));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'dues')
      )
    );

    // Payments
    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'payments'), orderBy('paymentDate', 'desc'), limit(1000)),
        (snap) => {
          setPayments(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentRecord, 'id'>) })));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'payments')
      )
    );

    // Administrators
    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'administrators'), orderBy('email', 'asc'), limit(50)),
        (snap) => {
          setAdministrators(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Administrator, 'id'>) }))
          );
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'administrators')
      )
    );

    // Balance Adjustments
    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'balance_adjustments'), orderBy('createdAt', 'desc'), limit(100)),
        (snap) => {
          setBalanceAdjustments(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BalanceAdjustment, 'id'>) }))
          );
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'balance_adjustments')
      )
    );

    // Audit Logs
    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(250)),
        (snap) => {
          setAuditLogs(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLogRecord, 'id'>) }))
          );
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'audit_logs')
      )
    );

    // Backups
    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'backups'), orderBy('createdAt', 'desc'), limit(100)),
        (snap) => {
          setBackups(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BackupRecord, 'id'>) })));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'backups')
      )
    );

    return () => {
      unsubscribers.forEach((unsub) => unsub());
    };
  }, [authStatus, user]);

  // Derived financial calculations using exact required formula
  const summary = useMemo<FinancialSummary>(() => {
    const currentMonth = todayISO().slice(0, 7);
    let totalIncome = 0;
    let totalExpense = 0;
    let totalDuesIncome = 0;
    let monthlyIncome = 0;
    let monthlyExpense = 0;

    for (const tx of transactions) {
      const amount = Number(tx.amount) || 0;
      if (tx.type === 'income') {
        totalIncome += amount;
        if (tx.categoryId === 'cat_iuran_anggota' || Boolean(tx.paymentId) || Boolean(tx.dueId)) {
          totalDuesIncome += amount;
        }
        if (tx.date.startsWith(currentMonth)) {
          monthlyIncome += amount;
        }
      } else {
        totalExpense += amount;
        if (tx.date.startsWith(currentMonth)) {
          monthlyExpense += amount;
        }
      }
    }

    const initialBalance = Number(settings.initialBalance) || 0;
    // Saldo Akhir = Saldo Awal + Total Pemasukan - Total Pengeluaran
    const currentBalance = initialBalance + totalIncome - totalExpense;

    return {
      initialBalance,
      totalIncome,
      totalExpense,
      totalDuesIncome,
      currentBalance,
      transactionCount: transactions.length,
      activeMemberCount: members.filter((m) => m.status === 'Aktif').length,
      totalMemberCount: members.length,
      monthlyIncome,
      monthlyExpense,
    };
  }, [transactions, members, settings.initialBalance]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('popup-closed-by-user') || msg.includes('cancelled-popup-request')) {
        return;
      }
      setAuthError('Gagal masuk dengan Google. Pastikan pop-up browser tidak diblokir.');
      console.error('Google Sign-In error:', err);
    }
  }, []);

  const logout = useCallback(async () => {
    if (auth.currentUser?.email && authStatus === 'authorized') {
      await logAuditEvent({
        action: 'LOGOUT',
        entityType: 'session',
        entityId: emailToAdminId(auth.currentUser.email),
        summary: `${auth.currentUser.displayName || auth.currentUser.email} keluar dari sistem.`,
      });
    }
    await signOut(auth);
  }, [authStatus]);

  const isSuperAdmin = useMemo(() => {
    if (!user?.email) return false;
    return (
      user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL ||
      adminProfile?.role === 'super_admin'
    );
  }, [user, adminProfile]);

  const canWrite = useMemo(() => {
    if (isSuperAdmin) return true;
    return (
      adminProfile?.active === true &&
      ['super_admin', 'admin', 'bendahara'].includes(adminProfile.role)
    );
  }, [adminProfile, isSuperAdmin]);

  // Keep public non-PII balance & monthly report automatically synchronized (debounced 1.2s)
  const lastPublicSyncSig = useRef<string>('');
  useEffect(() => {
    if (authStatus !== 'authorized' || !canWrite || dataLoading) return;
    if (categories.length === 0) return;

    const sig = JSON.stringify({
      app: settings.appName,
      org: settings.organizationName,
      sub: settings.appSubtitle,
      logo: settings.logoUrl,
      foot: settings.footerText,
      fy: settings.fiscalYear,
      init: settings.initialBalance,
      tx: transactions.map((t) => `${t.id}:${t.date}:${t.type}:${t.categoryId}:${t.title}:${t.description}:${t.amount}:${t.paymentMethod}`).join('|'),
      cat: categories.map((c) => `${c.id}:${c.name}`).join('|'),
      mem: members.map((m) => `${m.id}:${m.memberCode}:${m.fullName}:${m.status}`).join('|'),
      due: dues.map((d) => `${d.id}:${d.name}:${d.amount}:${d.frequency}:${d.active}`).join('|'),
      pay: payments.map((p) => `${p.id}:${p.dueId}:${p.memberId || ''}:${p.payerName}:${p.period}:${p.amountDue}:${p.amountPaid}:${p.status}:${p.paymentDate}`).join('|'),
    });

    if (sig === lastPublicSyncSig.current) return;

    const timer = window.setTimeout(() => {
      lastPublicSyncSig.current = sig;
      reconcilePublicData(settings, transactions, categories, members, dues, payments).catch((err) => {
        console.error('Public report sync error:', err);
        lastPublicSyncSig.current = '';
      });
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [authStatus, canWrite, dataLoading, settings, transactions, categories, members, dues, payments]);

  // Automatically backfill any unlinked Iuran income transactions (e.g., recorded before auto-sync)
  const syncedIuranSigRef = useRef<string>('');
  const syncingIuranRef = useRef<boolean>(false);
  useEffect(() => {
    if (authStatus !== 'authorized' || !canWrite || dataLoading || !user?.email) return;
    if (categories.length === 0 || syncingIuranRef.current) return;

    const unlinked = findUnlinkedIuranTransactions(transactions, categories, payments, members);
    if (unlinked.length === 0) return;

    const sig = unlinked
      .map((t) => `${t.id}:${t.amount}:${t.date}`)
      .sort()
      .join('|');
    if (sig === syncedIuranSigRef.current) return;

    const timer = window.setTimeout(() => {
      if (syncingIuranRef.current) return;
      syncingIuranRef.current = true;
      syncedIuranSigRef.current = sig;
      syncUnlinkedIuranTransactions({
        transactions,
        categories,
        members,
        dues,
        payments,
        adminEmail: user.email!,
        adminName: adminProfile?.name || user.displayName || user.email!,
      })
        .catch((err) => {
          console.warn('Auto-sync unlinked iuran failed:', err);
          syncedIuranSigRef.current = '';
        })
        .finally(() => {
          syncingIuranRef.current = false;
        });
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [authStatus, canWrite, dataLoading, user, adminProfile, transactions, categories, members, dues, payments]);

  return (
    <AppContext.Provider
      value={{
        user,
        authStatus,
        authError,
        adminProfile,
        canWrite,
        isSuperAdmin,
        dataLoading,
        settings,
        categories,
        transactions,
        members,
        dues,
        payments,
        administrators,
        balanceAdjustments,
        auditLogs,
        backups,
        summary,
        signInWithGoogle,
        logout,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
