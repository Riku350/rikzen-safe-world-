# RIKZEN SAFE WORLD — Firestore Security Specification

## 1. Data Invariants
1. **Strict Owner Isolation (PII Protection)**: No authenticated user may `get`, `list`, `create`, `update`, or `delete` any document under `/users/{otherUserId}` or any of its subcollections.
2. **Verified Identity Mandate**: Every read and write operation requires `request.auth != null` and `request.auth.token.email_verified == true`.
3. **Master Gate**: Creating any subcollection record (`websites`, `vaultRecords`, `prompts`, `digitalIds`, `qrRecords`, `securitySettings`, `trustedDevices`, `activityLogs`) requires that `/users/{userId}` already exists (`exists(...)`).
4. **Immutable Ownership & Timestamps**: `ownerId`, `uid`, `rswId`, `email`, and `createdAt` can never be mutated after creation. `createdAt == request.time` on create; `updatedAt == request.time` on update.
5. **Strict Key Allowlists & Size Caps**: Every entity validates required keys, disallows unknown/shadow keys (`hasOnly`), enforces `.size()` limits on every string matching `firebase-blueprint.json`, and validates path IDs via `isValidId()`.
6. **Monotonic Sequence Counter**: `/counters/userSequence` may only be created with `current == 1` or incremented by strictly `+1`.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Cross-User Profile Read**: User B attempts `get(/users/userA)` -> DENIED.
2. **User Directory Enumeration**: User A attempts `list(/users)` -> DENIED.
3. **Shadow Field Injection on Profile**: User A creates `/users/userA` with extra field `isAdmin: true` -> DENIED.
4. **Owner Spoofing in Website Create**: User A creates `/users/userA/websites/w1` with `ownerId: "userB"` -> DENIED.
5. **Unverified Email Write**: User with `email_verified: false` writes to `/users/userA/websites/w1` -> DENIED.
6. **ID Poisoning**: User A writes to `/users/userA/websites/bad$id!with/junk` or 200-char ID -> DENIED.
7. **Timestamp Forgery**: User A creates `/users/userA/prompts/p1` with backdated `createdAt` instead of `request.time` -> DENIED.
8. **Immutable Field Tampering**: User A updates `/users/userA` attempting to alter `rswId` or `createdAt` -> DENIED.
9. **Vault Plaintext/Shadow Field Injection**: User A creates `/users/userA/vaultRecords/v1` with unknown `password` plaintext field -> DENIED.
10. **Invalid Auto-Lock Interval**: User A updates `/users/userA/securitySettings/config` with `autoLockMinutes: 999` -> DENIED.
11. **Activity Log Tampering**: User A attempts `update` on `/users/userA/activityLogs/log1` -> DENIED (immutable).
12. **Counter Decrement / Jump**: User A updates `/counters/userSequence` from `5` to `1` or `100` -> DENIED.
