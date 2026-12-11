# Security Specification — Atlas Saga Chapter 1

## 1. Data Invariants
- Every `/users/{userId}` document belongs strictly to `request.auth.uid == userId`.
- `ownerId` is immutable after creation and must always equal `request.auth.uid`.
- `createdAt` is immutable after creation and equals `request.time` on creation.
- `updatedAt` must equal `request.time` on both create and update.
- All strings have explicit `.size()` bounds; hex colors match `^#[0-9a-fA-F]{6}$`.
- `hairStyle` is restricted to `['short', 'long', 'bald', 'cap']`.
- `chapterStep` is restricted to `['creator', 'house', 'city', 'guild', 'cart', 'cave', 'complete']`.
- No collection-wide `list` is allowed on `/users`; only single-document `get` by the verified owner.

## 2. Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read on `/users/u1`
2. Unauthenticated write on `/users/u1`
3. Cross-user read on `/users/u2` while signed in as `u1`
4. Cross-user create on `/users/u2` while signed in as `u1`
5. Identity spoofing: creating `/users/u1` with `ownerId: "u2"`
6. Ghost/Shadow field injection: creating `/users/u1` with extra `isAdmin: true`
7. Oversized `displayName` (> 20 chars)
8. Oversized `faceThumb` (> 8000 chars)
9. Invalid `hairColor` (`"red"` instead of `"#rrggbb"`)
10. Invalid `chapterStep` (`"hax"`)
11. Mutating immutable `createdAt` or `ownerId` on update
12. Listing `/users` collection
