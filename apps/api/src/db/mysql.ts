import { createPool, type Pool, type PoolConnection, type ResultSetHeader, type RowDataPacket } from 'mysql2/promise';
import { executeTransaction, TransactionOutcomeUnknown } from './transaction-outcome.ts';

export interface DatabaseConfig { host: string; port: number; user: string; password: string; database?: string }
export type Row = Record<string, unknown>;
type Values = readonly (string | number | null | Buffer)[];

export class Database {
  private wrote = false;
  private namedLocks = new Set<string>();
  private lockDepth = 0;
  constructor(private readonly executor: Pool | PoolConnection, private readonly pool?: Pool,
    readonly readCacheClock = { version: 0 }) {}
  async all(sql: string, values: Values = []): Promise<Row[]> {
    const [rows] = await this.executor.query<RowDataPacket[]>(sql, [...values]);
    return rows;
  }
  async get(sql: string, values: Values = []): Promise<Row | undefined> {
    return (await this.all(sql, values))[0];
  }
  async run(sql: string, values: Values = []): Promise<{ changes: number }> {
    const mutation = /^\s*(INSERT|UPDATE|DELETE|REPLACE|ALTER|DROP|CREATE|TRUNCATE|RENAME|LOAD|CALL)\b/i.test(sql);
    const end = /^\s*(COMMIT|ROLLBACK)\b/i.test(sql),
      invalidate = mutation || (end && this.wrote);
    if (mutation) this.wrote = true;
    if (invalidate) this.readCacheClock.version++;
    try {
      const [result] = await this.executor.query<ResultSetHeader>(sql, [...values]);
      return { changes: result.affectedRows };
    } finally {
      if (invalidate) this.readCacheClock.version++;
      if (end || /^\s*START TRANSACTION\b/i.test(sql)) this.wrote = false;
    }
  }
  /** Hold a MySQL advisory lock on this connection until transaction end. */
  async acquireNamedLock(name: string, timeoutSeconds = 5): Promise<boolean> {
    const row = await this.get('SELECT GET_LOCK(?,?) AS ok', [name, timeoutSeconds]);
    if (Number(row?.ok) !== 1) return false;
    this.namedLocks.add(name);
    return true;
  }
  async releaseNamedLocks(): Promise<void> {
    const names = [...this.namedLocks];
    this.namedLocks.clear();
    for (const name of names) {
      try {
        await this.run('SELECT RELEASE_LOCK(?)', [name]);
      } catch {
        // Connection teardown releases advisory locks as well.
      }
    }
  }
  async withConnection<T>(work: (db: Database) => Promise<T>): Promise<T> {
    if (!this.pool) return work(this);
    const connection = await this.pool.getConnection();
    let reusable = true;
    const db = new Database(connection, undefined, this.readCacheClock);
    db.lockDepth = 1;
    try { return await work(db); }
    catch (error) {
      if (error instanceof TransactionOutcomeUnknown) { reusable = false; connection.destroy(); }
      throw error;
    }
    finally {
      db.lockDepth = 0;
      if (reusable) {
        await db.releaseNamedLocks();
        connection.release();
      }
    }
  }
  async transaction<T>(work: (db: Database) => Promise<T>): Promise<T> {
    if (!this.pool) {
      this.lockDepth += 1;
      try {
        return await work(this);
      } finally {
        this.lockDepth -= 1;
        if (this.lockDepth === 0) await this.releaseNamedLocks();
      }
    }
    return this.withConnection((db) => executeTransaction(db, work));
  }
  async readSnapshot<T>(work: (db: Database) => Promise<T>): Promise<T> {
    return this.withConnection(async (db) => {
      await db.run('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
      await db.run('START TRANSACTION READ ONLY');
      try {
        const result = await work(db);
        await db.run('COMMIT');
        return result;
      } catch (error) {
        await db.run('ROLLBACK');
        throw error;
      }
    });
  }
  async close(): Promise<void> { if (this.pool) await this.pool.end(); }
  async ping(): Promise<void> {
    if (!this.pool) { await this.get('SELECT 1 AS connected'); return; }
    const connection = await this.pool.getConnection();
    try { await connection.ping(); }
    finally { connection.release(); }
  }
}

export function openDatabase(config: DatabaseConfig): Database {
  const pool = createPool({
    ...config, charset: 'utf8mb4', timezone: 'Z', dateStrings: true,
    decimalNumbers: false, supportBigNumbers: true, bigNumberStrings: true,
    connectionLimit: 8, multipleStatements: false, connectTimeout: 5000,
  });
  return new Database(pool, pool);
}
