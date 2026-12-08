# N-AURORA Firestore Security Specification

## Data Invariants
1. Default-deny catch-all at root (`match /{document=**} { allow read, write: if false; }`).
2. PII (`email`, `phone`, `fullName`) is strictly isolated under `/users/{userId}/private/{docId}` and readable only by the verified owner or verified admin.
3. Users can never create or elevate admin documents under `/admins/{adminId}` or set privilege fields.
4. All timestamps (`createdAt`, `updatedAt`) must equal `request.time`.
5. All document IDs are validated with `isValidId()` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).

## Adversarial Test Cases ("Dirty Dozen")
1. Unauthenticated read on `/users/{userId}/private/info` -> `PERMISSION_DENIED`.
2. Non-owner read on `/users/{otherUid}/private/info` -> `PERMISSION_DENIED`.
3. Spoofed unverified email token attempting admin action -> `PERMISSION_DENIED`.
4. Shadow field injection (`role: 'admin'`) on `/users/{userId}` create -> `PERMISSION_DENIED`.
5. Oversized string (> 128 chars) as document ID -> `PERMISSION_DENIED`.
6. Client-forged `createdAt` timestamp != `request.time` -> `PERMISSION_DENIED`.
7. Modifying immutable `ownerId` on update -> `PERMISSION_DENIED`.
8. Non-admin updating `/membershipPlans/{planId}` -> `PERMISSION_DENIED`.
9. Non-admin creating `/admins/{uid}` -> `PERMISSION_DENIED`.
10. Blanket list query on `/users/{userId}/private` by non-owner -> `PERMISSION_DENIED`.
11. Invalid `totalEarned` negative value on `/users/{userId}` -> `PERMISSION_DENIED`.
12. Deleting `/membershipPlans/{planId}` as non-admin -> `PERMISSION_DENIED`.
