import { describe, expect, it, vi } from 'vitest';
import { releaseTransactionClient } from './transaction-cleanup.js';
describe('releaseTransactionClient', () => {
  it('rolls back before releasing an unfinished transaction', async () => {
    const client = { query: vi.fn().mockResolvedValue(undefined), release: vi.fn() };
    await releaseTransactionClient(client, true);
    expect(client.query).toHaveBeenCalledWith('ROLLBACK');
    expect(client.query.mock.invocationCallOrder[0]).toBeLessThan(client.release.mock.invocationCallOrder[0]);
    expect(client.release).toHaveBeenCalledWith();
  });
  it('releases a committed transaction without rollback', async () => {
    const client = { query: vi.fn(), release: vi.fn() };
    await releaseTransactionClient(client, false);
    expect(client.query).not.toHaveBeenCalled();
    expect(client.release).toHaveBeenCalledWith();
  });
  it('destroys the client if rollback fails', async () => {
    const error = new Error('connection failed');
    const client = { query: vi.fn().mockRejectedValue(error), release: vi.fn() };
    await expect(releaseTransactionClient(client, true)).rejects.toBe(error);
    expect(client.release).toHaveBeenCalledOnce();
    expect(client.release).toHaveBeenCalledWith(error);
  });
});

describe('withTransaction', () => {
  it('rolls back a quota-denied early return after locking rows', async () => {
    const calls: string[] = [];
    const client = {
      query: vi.fn(async (sql: string) => { calls.push(sql); }),
      release: vi.fn(() => { calls.push('release'); }),
    };
    const { withTransaction } = await import('./transaction-cleanup.js');
    const result = await withTransaction(client, async () => {
      await client.query('SELECT FOR UPDATE');
      return { isError: true, error: 'quota_exceeded' };
    });
    expect(result).toEqual({ isError: true, error: 'quota_exceeded' });
    expect(calls).toEqual(['BEGIN', 'SELECT FOR UPDATE', 'ROLLBACK', 'release']);
  });
});
