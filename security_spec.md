# YuFA Security Specification (Payload-First TDD)

## 1. Data Invariants
1. A `users/{userId}` document can only be created by the verified owner (`request.auth.uid == userId`), MUST initialize with `plan == 'Basic'` and `planExpiresAt == null`, and the client can NEVER modify `plan`, `planExpiresAt`, `uid`, `email`, or `createdAt` on update.
2. A `chats/{chatId}` document belongs strictly to `userId == request.auth.uid`. Non-owners cannot `get`, `list`, `create`, `update`, or `delete`.
3. A `chats/{chatId}/messages/{messageId}` document must satisfy the Master Gate: its parent `chats/{chatId}` document belongs to `request.auth.uid`, and `message.userId == request.auth.uid` and `message.chatId == chatId`.
4. `usage/{usageId}` documents are strictly read-only for the owning user (`resource.data.userId == request.auth.uid`) and CANNOT be created, updated, or deleted from the client.
5. `codes/{codeId}` and `redeemAttempts/{attemptId}` are completely locked down from all client access (`allow read, write: if false`).
6. All document IDs (`userId`, `chatId`, `messageId`) must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` chars.
7. All strings must enforce `.size()` limits, arrays must enforce `.size() <= MAX` and element checks, and timestamps (`createdAt`, `updatedAt`) must equal `request.time`.

## 2. Dirty Dozen Malicious Payloads
1. **Privilege Escalation on Create**: Creating `/users/{uid}` with `plan: "Ultra"`. -> Denied.
2. **Plan Tampering on Update**: Updating `/users/{uid}` to set `plan: "Max"` or `planExpiresAt`. -> Denied.
3. **Shadow Field Injection**: Updating `/users/{uid}` with extra field `isAdmin: true`. -> Denied by `affectedKeys().hasOnly(...)`.
4. **Email Spoofing**: Writing `/users/{uid}` when `request.auth.token.email_verified == false`. -> Denied.
5. **Cross-User PII Read**: Reading `/users/{otherUid}` as an authenticated non-owner. -> Denied.
6. **ID Poisoning**: Creating `/chats/<1.5KB-string>` or `/chats/bad..id`. -> Denied by `isValidId()`.
7. **Orphan Message Creation**: Creating `/chats/{otherUsersChat}/messages/{msgId}` with spoofed `userId: request.auth.uid`. -> Denied by Master Gate `getAfter(/chats/{chatId}).data.userId == request.auth.uid`.
8. **Client Quota Tampering**: Writing or deleting `/usage/{uid}_2026-12-02` directly from client SDK. -> Denied (`allow write: if false`).
9. **Code Enumeration / Redemption Bypass**: Reading or writing `/codes/{codeId}` from client SDK. -> Denied (`allow read, write: if false`).
10. **Rate-Limit Bypass**: Deleting `/redeemAttempts/{uid}` from client SDK. -> Denied (`allow read, write: if false`).
11. **Timestamp Forgery**: Creating a chat with backdated `createdAt`. -> Denied (`incoming().createdAt == request.time`).
12. **Blanket Chat Listing**: Querying `/chats` without `where('userId', '==', uid)` or accessing another user's chats. -> Denied by `resource.data.userId == request.auth.uid`.
