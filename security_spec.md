# CineMatch Security Specification

## 1. Data Invariants

1. **PII Isolation**: Private user records (`/users/{userId}`) containing `email` may only be read or written by the authenticated owner whose `uid == userId` with verified email (`email_verified == true`). Public discovery uses `/publicProfiles/{userId}` and `/handles/{handle}` without PII fields.
2. **Owner-Bound Lists & Media**: Watchlists (`/users/{userId}/lists/{listId}`) and tracked movies/series (`/users/{userId}/mediaItems/{itemKey}`) belong strictly to `userId`. `ownerId` is immutable after creation.
3. **Friend-Scoped Watchlist Sharing**: `/sharedWantToWatch/{docId}` documents require `ownerId == request.auth.uid` on write and enforce `request.auth.uid in resource.data.allowedViewerIds` on both `get` and `list`.
4. **Session Membership Checks**: All subcollections under `/matchSessions/{sessionId}` (`participants`, `candidates`, `swipes`) validate membership against the parent `/matchSessions/{sessionId}` document's `participantIds` array via `get()`.
5. **Terminal State Locking**: Once a `matchSession` transitions to `status == 'closed'`, no further updates to participants, status, or swipes are permitted.
6. **Temporal & Schema Integrity**: Every `create` validates exact required and allowed keys (`hasAll` + `hasOnly`), type/size limits, regex ID guards, and `createdAt == request.time` / `updatedAt == request.time`.

## 2. Adversarial Test Cases

1. **Identity Spoofing on User Create**: Creating `/users/victim_uid` while signed in as `attacker_uid` with `uid: "victim_uid"`. -> `PERMISSION_DENIED`
2. **Unexpected Field Injection**: Creating `/users/attacker_uid` with all valid fields plus `isAdmin: true`. -> `PERMISSION_DENIED`
3. **PII Cross-Read**: Signed-in `attacker_uid` calling `get` on `/users/victim_uid`. -> `PERMISSION_DENIED`
4. **Unverified Email Write**: Creating `/publicProfiles/u1` with `request.auth.token.email_verified == false`. -> `PERMISSION_DENIED`
5. **Handle Hijack**: Overwriting an existing `/handles/popular_name` document with a new `uid`. -> `PERMISSION_DENIED`
6. **Invalid Document ID**: Creating `/users/u1/lists/<1500_char_id>` violating `isValidId()`. -> `PERMISSION_DENIED`
7. **Unbounded Array Size**: Updating `streamingIds` with 500 elements (`size() > 25`). -> `PERMISSION_DENIED`
8. **Timestamp Forgery**: Creating a `matchSessions` doc with backdated `createdAt` instead of `request.time`. -> `PERMISSION_DENIED`
9. **Unauthorized List Read on Shared Watchlists**: Calling `list` on `/sharedWantToWatch` without `request.auth.uid in resource.data.allowedViewerIds`. -> `PERMISSION_DENIED`
10. **Non-Participant Swipe Injection**: Writing `/matchSessions/s1/swipes/movie_1__attacker` when `attacker` is not in `matchSessions/s1.participantIds`. -> `PERMISSION_DENIED`
11. **Terminal State Bypass**: Updating a `matchSessions` doc after `status == 'closed'`. -> `PERMISSION_DENIED`
12. **Impersonated Swipe**: Participant `u1` attempting to write `/matchSessions/s1/swipes/movie_1__u2` with `uid: "u2"`. -> `PERMISSION_DENIED`
