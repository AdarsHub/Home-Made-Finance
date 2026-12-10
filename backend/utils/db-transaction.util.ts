import mongoose, { ClientSession } from 'mongoose';

export async function runInTransaction<T>(
  work: (session: ClientSession | undefined) => Promise<T>
): Promise<T> {
  if (mongoose.connection.readyState !== 1) {
    return work(undefined);
  }

  let session: ClientSession | undefined;
  try {
    session = await mongoose.startSession();
  } catch {
    return work(undefined);
  }

  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (err: any) {
    // Standalone MongoDB instances without a replica set reject transactions; fall back safely
    const msg = String(err?.message || '');
    if (
      msg.includes('Transaction numbers are only allowed on a replica set') ||
      msg.includes('sessions are not supported')
    ) {
      return work(undefined);
    }
    throw err;
  } finally {
    await session.endSession().catch(() => {});
  }
}
