/** Close an unfinished transaction before returning a client to the pool. */
export async function releaseTransactionClient(
  client: { query(sql: string): Promise<unknown>; release(error?: Error): void },
  transactionOpen: boolean,
): Promise<void> {
  if (transactionOpen) {
    try { await client.query('ROLLBACK'); }
    catch (error) {
      client.release(error instanceof Error ? error : new Error('Rollback failed'));
      throw error;
    }
  }
  client.release();
}

/** Run a transaction; returning without commit always rolls it back. */
export async function withTransaction<T>(
  client: { query(sql: string): Promise<unknown>; release(error?: Error): void },
  operation: (commit: () => Promise<void>) => Promise<T>,
): Promise<T> {
  let open = false;
  try {
    await client.query('BEGIN');
    open = true;
    return await operation(async () => {
      await client.query('COMMIT');
      open = false;
    });
  } finally {
    await releaseTransactionClient(client, open);
  }
}
