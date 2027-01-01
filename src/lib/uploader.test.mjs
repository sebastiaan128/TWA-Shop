import { describe, it, expect } from 'vitest';
import { uploaderOf } from './uploader.mjs';

const user = { id: '123456789012345678', username: 'pred_cc', globalName: 'Pred' };

describe('uploaderOf', () => {
  it('uses the server name first', () => {
    expect(uploaderOf({ user, member: { displayName: 'Big Pred' } })).toEqual({ id: '123456789012345678', name: 'Big Pred' });
  });
  it('then the global name, then the username', () => {
    expect(uploaderOf({ user, member: null }).name).toBe('Pred');
    expect(uploaderOf({ user: { ...user, globalName: null } }).name).toBe('pred_cc');
  });
});
