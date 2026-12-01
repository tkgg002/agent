import { describe, it, expect, vi, afterEach } from "vitest";
import { Pool } from "pg";

vi.mock("pg", () => ({ Pool: vi.fn() }));

import DbConnectorFactory from "../../../dbHandler/DbConnectorFactory";
import PostgresDb from "../../../dbHandler/postgres";
import MainProcess from "../../../data-transfers/main-process";
import { HealthCheckLogic } from "../../../logics/health-check.logic";

const logger: any = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };

describe("PostgresDb wrapper (symmetric with MariaDb)", () => {
  afterEach(() => { vi.clearAllMocks(); });

  it("PostgresDb connects through DbConnectorFactory with the provided options and hands over the pool", async () => {
    const connect = vi.fn().mockResolvedValue({ rawPool: { marker: 1 } });
    const getInstance = vi.spyOn(DbConnectorFactory, "getInstance").mockReturnValue({ connect } as any);
    const callback = vi.fn();
    await new PostgresDb(logger).createConnection(
      { alias: "trans-his-pg", host: "h", port: 5001, database: "d", username: "u", password: "s3cret", poolSize: 6 },
      callback
    );
    expect(connect).toHaveBeenCalledWith(
      { type: "postgres", host: "h", port: 5001, database: "d", username: "u", password: "s3cret", poolSize: 6 },
      "trans-his-pg"
    );
    expect(callback).toHaveBeenCalledWith(null, { marker: 1 });
    expect(Pool).not.toHaveBeenCalled();
    getInstance.mockRestore();
  });

  it("PostgresDb applies default port 5432 and poolSize 10 when omitted (symmetric with MariaDb)", async () => {
    const connect = vi.fn().mockResolvedValue({ rawPool: { marker: 2 } });
    const getInstance = vi.spyOn(DbConnectorFactory, "getInstance").mockReturnValue({ connect } as any);
    const callback = vi.fn();
    await new PostgresDb(logger).createConnection(
      { alias: "trans-his-pg", host: "h", database: "d", username: "u", password: "s3cret" },
      callback
    );
    expect(connect).toHaveBeenCalledWith(
      { type: "postgres", host: "h", port: 5432, database: "d", username: "u", password: "s3cret", poolSize: 10 },
      "trans-his-pg"
    );
    expect(callback).toHaveBeenCalledWith(null, { marker: 2 });
    getInstance.mockRestore();
  });

  it("PostgresDb answers the callback with the error when connection fails or has no pool", async () => {
    const callback = vi.fn();
    const settings = { alias: "trans-his-pg", host: "h", port: 5001, database: "d", username: "u", password: "s3cret", poolSize: 6 };

    const getInstance = vi.spyOn(DbConnectorFactory, "getInstance");
    getInstance.mockReturnValue({ connect: vi.fn().mockRejectedValue(new Error("refused")) } as any);
    await new PostgresDb(logger).createConnection(settings, callback);
    expect(callback).toHaveBeenLastCalledWith(expect.objectContaining({ message: "refused" }), null);

    getInstance.mockReturnValue({ connect: vi.fn().mockResolvedValue({}) } as any);
    await new PostgresDb(logger).createConnection(settings, callback);
    expect(callback).toHaveBeenLastCalledWith(expect.objectContaining({ message: expect.stringContaining("Pool instance missing") }), null);
    getInstance.mockRestore();
  });
});

describe("MainProcess.isDbConnected & HealthCheckLogic polymorphic check", () => {
  const redis: any = { ping: vi.fn().mockResolvedValue("PONG") };

  it("MainProcess.isDbConnected inspects Mongoose readyState, pg.Pool ended flag, and MariaDB pool truthiness", () => {
    const mainProcess = new MainProcess({ logger } as any, logger, {
      default: { readyState: 1 } as any,
      "payment-bill": { readyState: 0 } as any,
      "trans-his-pg": { ended: false, query: vi.fn() } as any,
      reconcile: { getConnection: vi.fn() } as any
    });
    expect(mainProcess.isDbConnected("default")).toBe(true);
    expect(mainProcess.isDbConnected("payment-bill")).toBe(false);
    expect(mainProcess.isDbConnected("trans-his-pg")).toBe(true);
    expect(mainProcess.isDbConnected("reconcile")).toBe(true);
    expect(mainProcess.isDbConnected("notification")).toBe(false);

    const endedMainProcess = new MainProcess({ logger } as any, logger, {
      "trans-his-pg": { ended: true } as any
    });
    expect(endedMainProcess.isDbConnected("trans-his-pg")).toBe(false);
  });

  it("HealthCheckLogic.checkDetailed delegates polymorphically to mainProcess.isDbConnected(alias) for every DB in DB_LIST", async () => {
    const isDbConnected = vi.fn((alias: string) => alias === "default" || alias === "trans-his-pg");
    const result = await new HealthCheckLogic(redis, { isDbConnected } as any).checkDetailed();
    expect(result.dbs.default.status).toBe("CONNECTED");
    expect(result.dbs["trans-his-pg"].status).toBe("CONNECTED");
    expect(result.dbs["trans-his-pg"].models).toEqual(["TransHisPgModel", "PartnerDisbursementTransPgModel"]);
    expect(result.dbs.reconcile.status).toBe("DISCONNECTED");
    expect(isDbConnected).toHaveBeenCalledWith("trans-his-pg");
  });
});
