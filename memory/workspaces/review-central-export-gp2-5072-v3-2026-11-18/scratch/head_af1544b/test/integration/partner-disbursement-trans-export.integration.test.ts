/**
 * Runs the export on a real Postgres with the history v2 schema (migrations 002-012) and an in-memory Mongo.
 * It seeds rows, so PARTNER_DISBURSEMENT_PG_IT_URL must point to a throwaway database; it refuses a non-empty table.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import ExcelJS from "exceljs";
import moment from "moment";
import mongoose, { Connection } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { Pool } from "pg";
import QueryBus from "../../domain/QueryBus";
import QueryHandlerFactory from "../../domain/QueryHandlerFactory";
import MerchantModel from "../../models/merchant/merchant.model";
import PaymentBillModel from "../../models/payment-bill/payment-bill.model";
import TransHisPgModel from "../../models/trans-his-pg/trans-his-pg.model";
import { SVC_ENV } from "../../svc-env";
import { PartnerDisbursementTransExport } from "../../logics/export/trans-his/partner-disbursement-trans.export";

const pgUrl = process.env.PARTNER_DISBURSEMENT_PG_IT_URL;
const PAYER_MERCHANT_ID = "64b000000000000000000001";
const MASTER_MERCHANT_ID = "64b000000000000000000002";
const OTHER_MERCHANT_ID = "64b000000000000000000003";

const FIELD_TYPES = {
  _id: "objectId", transId: "string", status: "string", value: "int32", serviceCode: "string", channelId: "string",
  createdAt: "date", info: "object", sender: "object", receiver: "object", transType: "string"
};

interface ISeedTrans {
  id: string;
  status: string;
  channelId: string;
  createdAt: Date;
  cdFlow: string;
  info: object;
  receiver?: object;
  isDelete?: boolean;
  connectorCode?: string;
  merchantTransId?: string;
  senderPartyType?: string;
  merchantInfoId?: string;
  senderMerchantId?: string;
}

const insertTrans = async (pool: Pool, trans: ISeedTrans): Promise<void> => {
  await pool.query(
    `INSERT INTO public.transaction_history (id, trans_id, trans_type, status, value, service_code, channel_id,
      is_delete, created_at, cd_flow, connector_code, sender_party_type, merchant_info_id, sender_merchant_id, merchant_trans_id)
     VALUES ($1, $2, 'PAY', $3, 150000, 'COLLECTION_DISBURSEMENT', $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      trans.id, `T-${trans.id}`, trans.status, trans.channelId, trans.isDelete ?? null, trans.createdAt, trans.cdFlow,
      trans.connectorCode ?? null, trans.senderPartyType ?? null, trans.merchantInfoId ?? null,
      trans.senderMerchantId ?? null, trans.merchantTransId ?? null
    ]
  );
  await pool.query(
    `INSERT INTO public.transaction_history_payload
      (transaction_history_id, info, sender, receiver, error, source_field_types)
     VALUES ($1, $2, '{}', $3, NULL, $4)`,
    [trans.id, JSON.stringify(trans.info), JSON.stringify(trans.receiver ?? {}), JSON.stringify(FIELD_TYPES)]
  );
};

describe.skipIf(!pgUrl)("PartnerDisbursementTransExport on Postgres history v2 + Mongo", () => {
  let pool: Pool;
  let mongoServer: MongoMemoryServer;
  let connection: Connection;
  let mainProcess: any;
  let queryBus: QueryBus;
  let exportDir: string;
  const logger: any = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
  const dateFr = moment().subtract(1, "days").toISOString();
  const dateTo = moment().add(1, "days").toISOString();
  const minutesAgo = (minutes: number) => moment().subtract(minutes, "minutes").toDate();

  const contextOf = (params: object): any => ({
    params: { exportType: "PartnerDisbursementTransExport", dateFr, dateTo, ...params },
    meta: { langCode: "vi", currentUser: { userId: "ops-admin-1", merchantId: null } },
    broker: { logger, emit: vi.fn() }
  });

  let originalSource: string | undefined;

  const readPage = async (params: object, cursor: unknown = null, limit = 50) => {
    const ctx = contextOf(params);
    const processor: any = new PartnerDisbursementTransExport(ctx, queryBus, {} as any);
    processor.mainProcess = mainProcess;
    const config = await processor.getConfig();
    const page = await queryBus.execute(config.query, ctx, { params: { cursor, limit } }, mainProcess);
    // the per-chunk enrichment of BaseExportProcessor
    const bills = await queryBus.execute(new config.subQueryClass(config.buildSubQueryParams(page.data)), ctx, {}, mainProcess);
    return { ...page, data: config.mergeData(page.data, bills.data) };
  };

  const transIdsOf = async (params: object) => {
    const page = await readPage(params);
    return page.data.map((item: any) => item.transId);
  };

  beforeAll(async () => {
    originalSource = SVC_ENV.get().TRANS_HIS_EXPORT_SOURCE;
    SVC_ENV.set("TRANS_HIS_EXPORT_SOURCE", "postgres");
    pool = new Pool({ connectionString: pgUrl, max: 4 });
    const existing = await pool.query("SELECT count(*) AS total FROM public.transaction_history");
    if (Number(existing.rows[0].total) > 0) {
      throw new Error("PARTNER_DISBURSEMENT_PG_IT_URL must be an empty throwaway database");
    }
    exportDir = fs.mkdtempSync(path.join(os.tmpdir(), "partner-disbursement-export-"));
    process.env.EXPORT_STORAGE_PATH = exportDir;
    mongoServer = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongoServer.getUri()).asPromise();

    await insertTrans(pool, {
      id: "d1", status: "SUCCESS", channelId: "BANK_TRANSFER", createdAt: minutesAgo(10), cdFlow: "DISBURSEMENT",
      info: { billId: { $numberInt: "101" }, bankConnector: "napas" }, receiver: { bankCode: "VCB" },
      connectorCode: "napas", merchantTransId: "MT-101", senderPartyType: "MERCHANT", merchantInfoId: MASTER_MERCHANT_ID,
      senderMerchantId: PAYER_MERCHANT_ID
    });
    await insertTrans(pool, {
      id: "d2", status: "PROCESSING", channelId: "WALLET", createdAt: minutesAgo(20), cdFlow: "DISBURSEMENT",
      info: { billId: "102", connector: "napas" }, senderPartyType: "WALLET_USER", merchantInfoId: MASTER_MERCHANT_ID,
      merchantTransId: "MT-102"
    });
    await insertTrans(pool, {
      id: "d3", status: "FAILED", channelId: "WALLET", createdAt: minutesAgo(30), cdFlow: "DISBURSEMENT",
      info: { billId: { $numberInt: "103" } }, senderPartyType: "MERCHANT", merchantInfoId: OTHER_MERCHANT_ID
    });
    await insertTrans(pool, {
      id: "deleted", status: "SUCCESS", channelId: "WALLET", createdAt: minutesAgo(5), cdFlow: "DISBURSEMENT",
      info: {}, isDelete: true
    });
    await insertTrans(pool, {
      id: "collection", status: "SUCCESS", channelId: "WALLET", createdAt: minutesAgo(5), cdFlow: "COLLECTION", info: {}
    });
    await insertTrans(pool, {
      id: "old", status: "SUCCESS", channelId: "WALLET", createdAt: moment().subtract(5, "days").toDate(),
      cdFlow: "DISBURSEMENT", info: {}
    });

    await connection.collection("payment-bills").insertMany([
      {
        _id: 101 as any, createdAt: minutesAgo(60), merchantTransId: "MT-101", merchantInfo: { email: "master@merchant.vn" },
        transactionParties: {
          payer: { merchantCode: "MC01", merchantName: "Cong Ty A" }, payee: { bankAccountNumber: "0011" }
        },
        embedData: { transactionType: "SETTLE" }
      },
      {
        _id: 102 as any, createdAt: minutesAgo(60), merchantTransId: "MT-102", merchantInfo: { email: "master@merchant.vn" },
        transactionParties: { payer: { userId: "U01", userName: "Nguyen Van A" } },
        embedData: { transactionType: "ADVANCE_SETTLE" }
      },
      {
        _id: 103 as any, createdAt: minutesAgo(60), merchantTransId: "MT-103", merchantInfo: { email: "other@merchant.vn" },
        transactionParties: { payer: { merchantCode: "MC02", merchantName: "Cong Ty B" } },
        embedData: { transactionType: "SETTLE" }
      }
    ]);
    await connection.collection("merchants").insertMany([
      {
        _id: new mongoose.Types.ObjectId(PAYER_MERCHANT_ID), merchantCode: "MC01", merchantEmail: "payer@merchant.vn",
        name: "Cong Ty A", merchantPhone: "0", isDelete: false
      },
      {
        _id: new mongoose.Types.ObjectId(MASTER_MERCHANT_ID), merchantCode: "MASTER",
        merchantEmail: "master@merchant.vn",
        name: "Master", merchantPhone: "0", isDelete: false
      }
    ]);

    mainProcess = {
      models: {
        TransHisPgModel: new TransHisPgModel(pool, logger),
        PaymentBillModel: new PaymentBillModel(connection, logger, []),
        MerchantModel: new MerchantModel(connection, logger, [])
      },
      logger,
      isDbConnected: () => true
    };
    const factory = new QueryHandlerFactory();
    factory.registerHandlers(mainProcess);
    queryBus = new QueryBus(factory);
  });

  afterAll(async () => {
    SVC_ENV.set("TRANS_HIS_EXPORT_SOURCE", originalSource);
    await pool?.end();
    await connection?.close();
    await mongoServer?.stop();
  });

  it("reads only non-deleted DISBURSEMENT rows of the range, newest first, joined with their bills", async () => {
    const page = await readPage({});
    expect(page.total).toBe(3);
    expect(page.data.map((item: any) => item.transId)).toEqual(["T-d1", "T-d2", "T-d3"]);
    expect(page.data[0]).toMatchObject({
      merchantTransId: "MT-101", merchantEmail: "master@merchant.vn", connector: "napas", transactionType: "SETTLE",
      payer: { type: "MERCHANT", code: "MC01", name: "Cong Ty A" }
    });
    expect(page.data[1]).toMatchObject({ connector: null, payer: { type: "USER", code: "U01" } });
  });

  it("applies each screen filter like the v2 list", async () => {
    expect(await transIdsOf({ payerCode: "MC01" })).toEqual(["T-d1"]);
    expect(await transIdsOf({ merchantTransId: "mt-10" })).toEqual(["T-d1", "T-d2"]);
    expect(await transIdsOf({ payerCode: "NOPE" })).toEqual([]);
    expect(await transIdsOf({ merchantEmail: "master@merchant.vn" })).toEqual(["T-d1", "T-d2"]);
    expect(await transIdsOf({ payerType: "USER" })).toEqual(["T-d2"]);
    expect(await transIdsOf({ status: "FAILED,PROCESSING" })).toEqual(["T-d2", "T-d3"]);
    expect(await transIdsOf({ connector: " NAPAS " })).toEqual(["T-d1"]);
    expect(await transIdsOf({ billId: "102" })).toEqual(["T-d2"]);
    expect(await transIdsOf({ billId: 103 })).toEqual(["T-d3"]);
    expect(await transIdsOf({ transactionType: "ADVANCE_SETTLE" })).toEqual(["T-d2"]);
  });

  it("pages with the keyset cursor without repeating or skipping rows", async () => {
    const first = await readPage({}, null, 2);
    const second = await readPage({}, first.nextCursor, 2);
    expect(first.data.map((item: any) => item.transId)).toEqual(["T-d1", "T-d2"]);
    expect(second.data.map((item: any) => item.transId)).toEqual(["T-d3"]);
    expect(second.nextCursor).toBeNull();
  });

  it("runs the SAGA and writes the screen columns to a real .xlsx", async () => {
    const progress: any[] = [];
    const redis: any = {
      enqueue: vi.fn(),
      setJobProgress: vi.fn(async (jobId: string, percent: number, status: string, extra?: any) => {
        progress.push({ status, extra });
      })
    };
    const ctx = contextOf({});
    const processor = new PartnerDisbursementTransExport(ctx, queryBus, redis);
    const job = { jobId: "job-pd-1", exportType: "PartnerDisbursementTransExport", langCode: "vi", params: ctx.params,
      currentUser: ctx.meta.currentUser };
    await processor.execute(job, mainProcess);

    const completed = progress.find(event => event.status === "COMPLETED");
    expect(completed?.extra.fileUrl).toMatch(/Giao_dich_chi_ho.*\.xlsx$/);
    const now = new Date();
    const month = (now.getMonth() + 1).toString();
    const savedPath = path.join(exportDir, now.getFullYear().toString(), month, completed.extra.fileUrl);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(savedPath);
    const sheet = workbook.worksheets[0];
    const rowValues = (index: number) => {
      const cells = Array.from(sheet.getRow(index).values as any[]).slice(1);
      return cells.map(cell => cell ?? "");
    };

    expect(sheet.rowCount).toBe(4);
    expect(rowValues(1)).toHaveLength(14);
    expect(rowValues(2).slice(2)).toEqual([
      "Thành công", "T-d1", 150000, "MT-101", "master@merchant.vn", "Merchant", "MC01", "C*** T** A",
      "Dịch vụ Thu chi hộ", "Chuyển khoản ngân hàng", "napas", "SETTLE"
    ]);
    expect(rowValues(3).slice(7, 13)).toEqual([
      "Người dùng Ví GooPay", "U01", "N***** V** A", "Dịch vụ Thu chi hộ", "Ví", ""
    ]);
  });
});
