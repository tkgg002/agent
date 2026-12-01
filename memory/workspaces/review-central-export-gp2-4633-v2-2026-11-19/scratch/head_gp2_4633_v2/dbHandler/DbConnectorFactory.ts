// <DOCUMENT filename="dbHandler/DbConnectorFactory.ts">
import { LoggerInstance } from "moleculer";
import mongoose from "mongoose";
import { Pool } from "pg";
import mysql from "mysql2";

// eslint-disable-next-line no-shadow
export enum DbType {
  MONGODB = "mongodb",
  POSTGRES = "postgres",
  MARIADB = "mariadb",
}

export interface DbConfig {
  type: DbType;
  uri?: string;
  host?: string;
  port?: number;
  database?: string;
  username?: string;
  password?: string;
  poolSize?: number; // Thêm tham số poolSize
}

export interface DbConnection {
  type: DbType;
  close: () => Promise<void>;
  query?: (sql: string, params?: any[]) => Promise<any>;
  // aggregate?: (pipeline: any[]) => Promise<any>; // for MongoDB
  mongooseConn?: mongoose.Connection;
  rawPool?: any;
}

class DbConnectorFactory {
  private static instance: DbConnectorFactory;
  private logger: LoggerInstance;

  // Cache connection
  private connections: Map<string, DbConnection> = new Map();

  // Cache connections is connecting
  private pendingConnections: Map<string, Promise<DbConnection>> = new Map();

  private constructor(logger: LoggerInstance) {
    this.logger = logger;
  }

  // Singleton Pattern
  public static getInstance(logger: LoggerInstance): DbConnectorFactory {
    if (!DbConnectorFactory.instance) {
      DbConnectorFactory.instance = new DbConnectorFactory(logger);
    }
    return DbConnectorFactory.instance;
  }

  public async connect(config: DbConfig, alias = "default"): Promise<DbConnection> {
    const key = this.getConnectionKey(config, alias);

    // 1. Check cache & Auto-Reconnect Logic
    if (this.connections.has(key)) {
      const cachedConn = this.connections.get(key)!;

      if (cachedConn.type === DbType.MONGODB && cachedConn.mongooseConn) {
        // 1 = connected, 2 = connecting
        if (cachedConn.mongooseConn.readyState !== 1 && cachedConn.mongooseConn.readyState !== 2) {
          this.logger.warn(
            `[DbConnectorFactory] MongoDB connection '${alias}' is disconnected (state: ${cachedConn.mongooseConn.readyState}). Reconnecting...`
          );
          this.connections.delete(key); // Delete cache to force reconnect
        } else {
          return cachedConn;
        }
      }
      // (Postgres/MariaDB) - Pool usually handles reconnects, but can add check if needed
      else {
        return cachedConn;
      }
    }

    if (this.pendingConnections.has(key)) {
      this.logger.debug(`Waiting for pending connection: ${key}`);
      return this.pendingConnections.get(key)!;
    }

    // Start new connection and store promise
    this.logger.info(`Initiating connection to ${config.type} (${alias}) with poolSize=${config.poolSize || 5}...`);

    const connectPromise = (async () => {
      try {
        let connection: DbConnection;
        switch (config.type) {
          case DbType.MONGODB:
            if (!config.uri) { throw new Error("MongoDB requires 'uri'"); }
            connection = await this.connectMongo(config);
            break;
          case DbType.POSTGRES:
            if (!config.host || !config.database) { throw new Error("Postgres requires host & database"); }
            connection = await this.connectPostgres(config);
            break;
          case DbType.MARIADB:
            if (!config.host || !config.database) { throw new Error("MariaDB requires host & database"); }
            connection = await this.connectMariaDB(config);
            break;
          default:
            throw new Error(`Unsupported DB type: ${config.type}`);
        }

        // store connection in cache
        this.connections.set(key, connection);
        return connection;
      } catch (error) {
        this.logger.error(`Failed to connect ${config.type} (${alias}):`, error);
        throw error;
      } finally {
        // Remove from pending map
        this.pendingConnections.delete(key);
      }
    })();

    this.pendingConnections.set(key, connectPromise);
    return connectPromise;
  }

  public async getConnection(alias: string): Promise<DbConnection | null> {
    for (const [key, conn] of this.connections.entries()) {
      if (key.includes(`:${alias}:`)) {
        // Check health status
        if (conn.type === DbType.MONGODB && conn.mongooseConn && conn.mongooseConn.readyState !== 1) {
          this.logger.warn(`[DbConnectorFactory] Found cached connection '${alias}' but it is disconnected. Removing form cache.`);
          this.connections.delete(key);
          return null; // Return null so caller knows to reconnect
        }
        return conn;
      }
    }
    return null;
  }

  public async closeAll(): Promise<void> {
    this.logger.info("Closing all database connections...");
    const promises = Array.from(this.connections.values()).map(conn => conn.close());
    await Promise.all(promises);
    this.connections.clear();
    this.pendingConnections.clear();
    this.logger.info("All database connections closed.");
  }

  /**
   * Create unique key for each DB config
   */
  private getConnectionKey(config: DbConfig, alias: string): string {
    const identity = config.uri ? config.uri : `${config.host}:${config.port}/${config.database}`;
    return `${config.type}:${alias}:${identity}`;
  }


  private async connectMongo(config: DbConfig): Promise<DbConnection> {
    const maxPoolSize = config.poolSize || 10; // Default 10 if not specified

    const conn = await mongoose.createConnection(config.uri!, {
      maxPoolSize,
      minPoolSize: 1, // Keep at least 1 connection open
      autoIndex: false, // performance for production
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000
    }).asPromise();

    conn.on("disconnected", () => {
      this.logger.warn(`MongoDB (${aliasFromUri(config.uri)}) disconnected.`);
    });
    conn.on("reconnected", () => {
      this.logger.info(`MongoDB (${aliasFromUri(config.uri)}) reconnected.`);
    });

    return {
      type: DbType.MONGODB,
      close: () => conn.close(),
      mongooseConn: conn
    };
  }

  private async connectPostgres(config: DbConfig): Promise<DbConnection> {
    const pool = new Pool({
      host: config.host!,
      port: config.port || 5432,
      database: config.database!,
      user: config.username,
      password: config.password,
      max: config.poolSize || 10, // Use poolSize
      connectionTimeoutMillis: 10000 // fail a connect instead of waiting for the OS
    });
    // an idle connection dropped by the proxy is an 'error' event of the pool: without a listener it would stop the process
    pool.on("error", err => this.logger.error(`Postgres pool (${config.host}:${config.port}/${config.database}) idle client error:`, err.message));

    await pool.query("SELECT 1");

    return {
      type: DbType.POSTGRES,
      close: () => pool.end(),
      query: async (sql: string, params?: any[]) => pool.query(sql, params),
      rawPool: pool
    };
  }

  private async connectMariaDB(config: DbConfig): Promise<DbConnection> {
    const pool = mysql.createPool({
      host: config.host!,
      port: config.port || 3306,
      database: config.database!,
      user: config.username,
      password: config.password,
      connectionLimit: config.poolSize || 10,
      waitForConnections: true,
      queueLimit: 0
    });

    const promisePool = pool.promise();
    await promisePool.query("SELECT 1");

    return {
      type: DbType.MARIADB,
      close: () => pool.end() as unknown as Promise<void>,
      query: async (sql: string, params?: any[]) =>
        // Using execute() ensures prepared statements (SQLi protection)
        promisePool.execute(sql, params)
      ,
      rawPool: promisePool
    };
  }


}

// Helper to log URI safely (optional)
function aliasFromUri(uri: string | undefined): string {
  return uri ? uri.split("@")[1] || "unknown" : "unknown";
}

export default DbConnectorFactory;
