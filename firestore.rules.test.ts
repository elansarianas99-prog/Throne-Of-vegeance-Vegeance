// Dirty Dozen Security Test Matrix for Atlas Saga firestore.rules
export const DIRTY_DOZEN_CASES = [
  { name: '1. Unauthenticated read /users/u1', path: '/users/u1', op: 'get', expected: 'PERMISSION_DENIED' },
  { name: '2. Unauthenticated write /users/u1', path: '/users/u1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: '3. Cross-user read /users/u2 as u1', path: '/users/u2', op: 'get', authUid: 'u1', expected: 'PERMISSION_DENIED' },
  { name: '4. Cross-user create /users/u2 as u1', path: '/users/u2', op: 'create', authUid: 'u1', expected: 'PERMISSION_DENIED' },
  { name: '5. Spoofed ownerId on create', path: '/users/u1', op: 'create', authUid: 'u1', data: { ownerId: 'u2' }, expected: 'PERMISSION_DENIED' },
  { name: '6. Shadow field isAdmin on create', path: '/users/u1', op: 'create', authUid: 'u1', data: { isAdmin: true }, expected: 'PERMISSION_DENIED' },
  { name: '7. Oversized displayName (>20)', path: '/users/u1', op: 'create', authUid: 'u1', data: { displayName: 'x'.repeat(21) }, expected: 'PERMISSION_DENIED' },
  { name: '8. Oversized faceThumb (>8000)', path: '/users/u1', op: 'create', authUid: 'u1', data: { faceThumb: 'x'.repeat(8001) }, expected: 'PERMISSION_DENIED' },
  { name: '9. Invalid hairColor format', path: '/users/u1', op: 'create', authUid: 'u1', data: { hairColor: 'red' }, expected: 'PERMISSION_DENIED' },
  { name: '10. Invalid chapterStep enum', path: '/users/u1', op: 'update', authUid: 'u1', data: { chapterStep: 'hax' }, expected: 'PERMISSION_DENIED' },
  { name: '11. Mutating immutable createdAt', path: '/users/u1', op: 'update', authUid: 'u1', data: { createdAt: 'tampered' }, expected: 'PERMISSION_DENIED' },
  { name: '12. Collection list on /users', path: '/users', op: 'list', authUid: 'u1', expected: 'PERMISSION_DENIED' },
];
