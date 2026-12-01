import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import ExcelJS from "exceljs";
import mongoose, { Connection } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import moment from "moment";
import MerchantModel from "../../models/merchant/merchant.model";
import TransHisModel from "../../models/trans-his/trans-his.model";
import QueryHandlerFactory from "../../domain/QueryHandlerFactory";
import QueryBus from "../../domain/QueryBus";
import { PartnerUserReserveExport } from "../../logics/export/trans-his/partner-user-reserve.export";
import { ExportLogic } from "../../logics/export.logic";

describe("PartnerUserReserveExport Real MongoDB & Excel SAGA Integration", () => {
    let mongoServer: MongoMemoryServer | null = null;
    let connection: Connection | null = null;
    let mainProcess: any;
    let queryBus: QueryBus;
    let tempExportDir: string;

    const mockLogger: any = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
    const dateFr = moment().subtract(1, "days").toISOString();
    const dateTo = moment().add(1, "days").toISOString();

    const runQuery = async (params: any) => {
        const ctx: any = {
            params: { exportType: "PartnerUserReserveExport", dateFr, dateTo, ...params },
            meta: { langCode: "vi" },
            broker: { logger: mockLogger, emit: vi.fn() }
        };
        const processor = new PartnerUserReserveExport(ctx, queryBus, { enqueue: vi.fn(), setJobProgress: vi.fn() } as any);
        (processor as any).validate();
        const config = (processor as any).getConfig();
        (processor as any).validatePrerequisites(mainProcess, config);
        const result = await queryBus.execute(config.query, ctx, { params: { cursor: 0, limit: 50 } }, mainProcess);
        // the per-chunk enrichment of BaseExportProcessor
        const sub = await queryBus.execute(new config.subQueryClass(config.buildSubQueryParams(result.data)), ctx, {}, mainProcess);
        result.data = config.mergeData(result.data, sub.data);
        return { processor, result, ids: result.data.map((d: any) => d.transId).sort() };
    };

    beforeAll(async () => {
        tempExportDir = fs.mkdtempSync(path.join(os.tmpdir(), "partner-user-reserve-export-"));
        process.env.EXPORT_STORAGE_PATH = tempExportDir;

        mongoServer = await MongoMemoryServer.create();
        connection = await mongoose.createConnection(mongoServer.getUri()).asPromise();

        const merchantModel = new MerchantModel(connection, mockLogger, []);
        const transHisModel = new TransHisModel(connection, mockLogger, []);
        mainProcess = {
            models: { MerchantModel: merchantModel, TransHisModel: transHisModel },
            logger: mockLogger,
            isDbConnected: () => true
        };

        const factory = new QueryHandlerFactory();
        factory.registerHandlers(mainProcess);
        queryBus = new QueryBus(factory);

        await (merchantModel as any).model.insertMany([
            { merchantCode: "MC_A", merchantEmail: "merchantA@goopay.vn", name: "Merchant A Co", merchantPhone: "0900000001" }
        ]);

        const now = moment().utc().toDate();
        const reserveTrans = (id: string, extra: any = {}) => ({
            transId: id,
            transType: "PARTNER_RESERVE",
            status: "SUCCESS",
            value: 300000,
            noted: "Nop khoan dam bao",
            sysTrans: false,
            sender: { customerId: "C1", phone: "0901234567", fullName: "Nguyen Van A" },
            createdAt: now,
            updatedAt: now,
            info: {
                receiverBalance: { $numberInt: "1000000" },
                senderBalance: 50,
                extData: { reserveId: "R-1", partnerUserId: "U-1", merchantCode: "MC_A", statusAfter: "AUTHORIZED", reserveLimit: 5000000 }
            },
            ...extra
        });
        await (transHisModel as any).model.collection.insertMany([
            reserveTrans("T-RES-1"),
            reserveTrans("T-REL-2", {
                isDelete: false,
                transType: "PARTNER_RESERVE_RELEASE",
                value: 200000,
                info: {
                    senderBalance: 1300000,
                    receiverBalance: 5,
                    extData: { reserveId: "R-2", partnerUserId: "U-2", merchantCode: "MC_A", statusAfter: "TERMINATED", reserveLimit: 0 }
                }
            }),
            reserveTrans("T-FAIL-3", {
                status: "FAILED",
                sender: { customerId: "C3", phone: "=1+1", fullName: "=cmd" },
                // partner-service writes statusAfter for a failed transfer too; it is not shown and not filtered on
                info: { receiverBalance: 100, extData: { reserveId: "R-3", partnerUserId: "U-3", merchantCode: "MC_GONE", statusAfter: "AUTHORIZED" } }
            }),
            // Not reserve movements: other transType, a deleted row, outside the date range
            reserveTrans("T-X-TYPE", { transType: "PAY" }),
            reserveTrans("T-X-DELETED", { isDelete: true }),
            reserveTrans("T-X-OLD", { createdAt: moment().subtract(10, "days").toDate() })
        ]);
    }, 60000);

    afterAll(async () => {
        if (connection) { await connection.close(); }
        if (mongoServer) { await mongoServer.stop(); }
        if (tempExportDir && fs.existsSync(tempExportDir)) {
            fs.rmSync(tempExportDir, { recursive: true, force: true });
        }
    });

    it("queues a job for exportType=PartnerUserReserveExport", async () => {
        const mockRedis: any = { enqueue: vi.fn().mockResolvedValue(undefined), setJobProgress: vi.fn() };
        const ctx: any = {
            params: { exportType: "PartnerUserReserveExport", dateFr, dateTo },
            meta: { langCode: "vi", account: { userId: "ops-admin-1", merchantId: null } },
            broker: { emit: vi.fn(), logger: mockLogger }
        };
        (ExportLogic as any).processorMap = {};
        const res = await new ExportLogic(ctx, mockRedis, queryBus).processExport();

        expect(res.code).toBe(1);
        expect(res.data.status).toBe("QUEUED");
        expect(mockRedis.enqueue).toHaveBeenCalledWith(
            "export:queue",
            expect.objectContaining({ exportType: "PartnerUserReserveExport" })
        );
    });

    it("returns only the two reserve transfer types inside the date range, without the deleted rows", async () => {
        const { ids, result } = await runQuery({});
        expect(ids).toEqual(["T-FAIL-3", "T-REL-2", "T-RES-1"]);
        expect(result.total).toBe(3);
    });

    it("filters by reserveId, partnerUserId, merchantCode, status and date", async () => {
        expect((await runQuery({ reserveId: "R-2" })).ids).toEqual(["T-REL-2"]);
        expect((await runQuery({ partnerUserId: "U-1" })).ids).toEqual(["T-RES-1"]);
        expect((await runQuery({ merchantCode: "MC_A" })).ids).toEqual(["T-REL-2", "T-RES-1"]);
        expect((await runQuery({ status: "FAILED" })).ids).toEqual(["T-FAIL-3"]);
        expect((await runQuery({ status: "SUCCESS,FAILED" })).ids).toEqual(["T-FAIL-3", "T-REL-2", "T-RES-1"]);
        expect((await runQuery({ dateFr: moment().subtract(20, "days").toISOString() })).ids)
            .toEqual(["T-FAIL-3", "T-REL-2", "T-RES-1", "T-X-OLD"]);
        // statusAfter is known for successful transfers only: the failed one is never returned for it
        expect((await runQuery({ statusAfter: "AUTHORIZED" })).ids).toEqual(["T-RES-1"]);
        expect((await runQuery({ statusAfter: "TERMINATED" })).ids).toEqual(["T-REL-2"]);
        expect((await runQuery({ statusAfter: "AUTHORIZED,TERMINATED" })).ids).toEqual(["T-REL-2", "T-RES-1"]);
        expect((await runQuery({ statusAfter: "AUTHORIZED", status: "FAILED" })).ids).toEqual([]);
    });

    it("adds the merchant email and name, empty when the merchant is gone", async () => {
        const { result } = await runQuery({ sortBy: "transId", sortType: "asc" });
        expect(result.data.map((d: any) => [d.transId, d.merchantEmail, d.merchantName])).toEqual([
            ["T-FAIL-3", "", ""],
            ["T-REL-2", "merchantA@goopay.vn", "Merchant A Co"],
            ["T-RES-1", "merchantA@goopay.vn", "Merchant A Co"]
        ]);
    });

    it("pages with the cursor", async () => {
        const ctx: any = {
            params: { exportType: "PartnerUserReserveExport", dateFr, dateTo, sortBy: "transId", sortType: "asc" },
            meta: { langCode: "vi" },
            broker: { logger: mockLogger, emit: vi.fn() }
        };
        const processor = new PartnerUserReserveExport(ctx, queryBus, { enqueue: vi.fn(), setJobProgress: vi.fn() } as any);
        const config = (processor as any).getConfig();

        const page1 = await queryBus.execute(config.query, ctx, { params: { cursor: 0, limit: 2 } }, mainProcess);
        expect(page1.data.map((d: any) => d.transId)).toEqual(["T-FAIL-3", "T-REL-2"]);
        expect(page1.total).toBe(3);
        expect(page1.nextCursor).toBe(2);

        const page2 = await queryBus.execute(config.query, ctx, { params: { cursor: 2, limit: 2 } }, mainProcess);
        expect(page2.data.map((d: any) => d.transId)).toEqual(["T-RES-1"]);
        expect(page2.total).toBe(0);
        expect(page2.nextCursor).toBeNull();
    });

    it("builds rows: balances for a reserve and a release (Extended JSON balance), neutralized formulas", async () => {
        const { processor, result } = await runQuery({ sortBy: "transId", sortType: "asc" });
        const [failed, release, reserve] = result.data.map((d: any) => (processor as any).transformRow(d, "vi"));

        expect(reserve).toHaveLength(16);
        expect(reserve.slice(0, 2)).toEqual([3, "R-1"]);
        expect(release[1]).toBe("R-2");
        expect(reserve[3]).toBe("C1");
        expect(reserve[4]).toBe("U-1");
        expect(reserve.slice(7, 10)).toEqual(["MC_A", "merchantA@goopay.vn", "Merchant A Co"]);
        expect(reserve.slice(12, 15)).toEqual([1000000, 1300000, "Thành công"]);

        expect(release.slice(12, 15)).toEqual([1300000, 1100000, "Thành công"]);

        expect(failed[5]).toBe("'=1+1");
        expect(failed[6]).toBe("'=cmd");
        expect(failed.slice(12, 15)).toEqual([100, "", "Thất bại"]);
    });

    it("runs the SAGA and writes a real .xlsx with 16 columns and only the reserve rows", async () => {
        const progressEvents: any[] = [];
        const mockRedis: any = {
            enqueue: vi.fn().mockResolvedValue(undefined),
            setJobProgress: vi.fn().mockImplementation(async (jobId: string, progress: number, status: string, extra?: any) => {
                progressEvents.push({ jobId, progress, status, extra });
            })
        };
        const params = { exportType: "PartnerUserReserveExport", dateFr, dateTo, sortBy: "transId", sortType: "asc" };
        const ctx: any = {
            params,
            meta: { langCode: "vi", currentUser: { userId: "ops-admin-1", merchantId: null } },
            broker: { logger: mockLogger, emit: vi.fn() }
        };

        const processor = new PartnerUserReserveExport(ctx, queryBus, mockRedis);
        await processor.execute(
            {
                jobId: "job-pur-1",
                exportType: "PartnerUserReserveExport",
                langCode: "vi",
                params,
                currentUser: { userId: "ops-admin-1", merchantId: null }
            },
            mainProcess
        );

        const completed = progressEvents.find(e => e.status === "COMPLETED");
        expect(completed).toBeDefined();
        expect(completed.extra.fileUrl).toMatch(/\.xlsx$/);

        const now = new Date();
        const savedPath = path.join(
            tempExportDir,
            now.getFullYear().toString(),
            (now.getMonth() + 1).toString(),
            completed.extra.fileUrl
        );
        expect(fs.existsSync(savedPath)).toBe(true);

        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.readFile(savedPath);
        const sheet = workbook.worksheets[0];

        // 1 header + 3 reserve movements
        expect(sheet.rowCount).toBe(4);
        const header = (sheet.getRow(1).values as any[]).slice(1);
        expect(header).toHaveLength(16);
        expect(header.slice(0, 3)).toEqual(["STT", "Mã bản ghi", "Ngày tạo"]);
        expect(header[15]).toBe("Ghi chú");

        const row3 = (sheet.getRow(4).values as any[]).slice(1);
        expect(row3.slice(0, 2)).toEqual([3, "R-1"]);
        expect(row3[4]).toBe("U-1");
        expect(row3[12]).toBe(1000000);
        expect(row3[13]).toBe(1300000);
    });
});
