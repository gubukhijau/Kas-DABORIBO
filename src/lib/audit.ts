import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { auth, db } from './firebase';
import { clampString } from './validation';
import type { AuditAction } from '../types';

export interface LogAuditParams {
  action: AuditAction;
  entityType: string;
  entityId?: string;
  summary: string;
  adminName?: string;
}

export async function logAuditEvent(params: LogAuditParams): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) return;

  try {
    const payload: Record<string, unknown> = {
      adminEmail: user.email.toLowerCase(),
      adminName: clampString(params.adminName || user.displayName || user.email, 120),
      action: params.action,
      entityType: clampString(params.entityType, 60),
      summary: clampString(params.summary, 400),
      createdAt: serverTimestamp(),
    };
    if (params.entityId) {
      payload.entityId = clampString(params.entityId, 128);
    }
    await addDoc(collection(db, 'audit_logs'), payload);
  } catch (err) {
    // Do not block primary UI flow if audit logging hits a transient issue, still log context
    console.error('Failed to write audit log:', err);
  }
}
