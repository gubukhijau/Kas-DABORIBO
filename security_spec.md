# Security Specification — REMAKO DABORIBO

## 1. Data Invariants
1. **Admin-Only Access**: Every collection containing financial or member PII (`transactions`, `members`, `dues`, `payments`, `categories`, `settings`, `balance_adjustments`, `audit_logs`, `backups`) is strictly inaccessible to unauthenticated users or Google accounts that are not active in `administrators` (except bootstrapped admin `tutorial.cs4@gmail.com`).
2. **Email Verification Mandate**: Every authenticated check requires `request.auth.token.email_verified == true` and `request.auth.token.email is string`.
3. **Immutable Audit Trail**: Documents in `audit_logs` and `balance_adjustments` can only be created by verified active admins with `createdAt == request.time`. `update` and `delete` are unconditionally denied (`false`).
4. **Positive Financial Amounts**: Every transaction `amount` must be strictly `> 0` and finite (`amount <= 1000000000000`). Dues `amount` must be `> 0`. Payment `amountPaid` must be `>= 0` and `<= amountDue * 10` (allowing overpayment protection bounds), and `amountDue > 0`.
5. **Relational Integrity**: Transaction `categoryId` must match `isValidId` and exist in `/categories/{categoryId}`. Payment `dueId` must match `isValidId` and exist in `/dues/{dueId}`.
6. **Temporal Integrity**: `createdAt` must equal `request.time` on create and remain immutable on update. `updatedAt` must equal `request.time` on create and update.
7. **Zero Shadow Fields**: All `create` operations enforce `keys().hasAll(...) && keys().hasOnly(...)`. All `update` operations enforce `isValid[Entity](incoming())` and `diff(existing()).affectedKeys().hasOnly(...)`.

## 2. Dirty Dozen Adversarial Payloads
1. **Unauthenticated read of `/transactions`**: Rejected (no `request.auth`).
2. **Unverified email matching admin email**: `email_verified: false` -> Rejected by `email_verified == true`.
3. **Non-admin Google user listing `/members`**: Rejected (PII isolation).
4. **Non-admin creating own entry in `/administrators` with `role: "super_admin"`**: Rejected (`isSuperAdmin()` required).
5. **Shadow field injection on `/transactions` create** (`{ ..., isApproved: true }`): Rejected by `hasOnly`.
6. **Negative amount transaction** (`amount: -50000`): Rejected by `amount > 0`.
7. **Forged `createdAt` timestamp** (`createdAt: "2020-01-01"`): Rejected by `createdAt == request.time`.
8. **Deleting an entry from `/audit_logs`**: Rejected (`allow delete: if false`).
9. **Updating an entry in `/audit_logs`**: Rejected (`allow update: if false`).
10. **ID Poisoning on `/transactions/{id}`** (1500-char ID or invalid chars): Rejected by `isValidId()`.
11. **Changing `createdBy` during transaction update**: Rejected by immutability guard `incoming().createdBy == existing().createdBy`.
12. **Viewer role mutating financial transactions**: Rejected (`hasWriteAccess()` requires `super_admin`, `admin`, or `bendahara`).
