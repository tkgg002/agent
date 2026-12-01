const { createRequire } = require("module");
const req = createRequire("/Users/trainguyen/Documents/work/centralized-export-service/package.json");
req("ts-node").register({
    transpileOnly: true,
    project: "/Users/trainguyen/Documents/work/centralized-export-service/tsconfig.json"
});

const mongoose = req("mongoose");
const { MongoMemoryServer } = req("mongodb-memory-server");
const PaymentBillModel = req("/Users/trainguyen/Documents/work/centralized-export-service/models/payment-bill/payment-bill.model");
const TransHisModel = req("/Users/trainguyen/Documents/work/centralized-export-service/models/trans-his/trans-his.model");
const { GetPaymentBillExportAuxiliaryHandler, DEFAULT_BILL_LOOKUP_LIMIT } = req("/Users/trainguyen/Documents/work/centralized-export-service/domain/handlers/payment-bill/GetPaymentBillExportAuxiliaryHandler");
const { GetPaymentBillExportAuxiliaryQuery } = req("/Users/trainguyen/Documents/work/centralized-export-service/domain/queries");
const Pure = req("/Users/trainguyen/Documents/work/centralized-export-service/logics/export/trans-his/partner-collection-trans-export.pure");

(async () => {
    const warnings = [];
    const logger = {
        info: () => {},
        debug: () => {},
        error: () => {},
        warn: (msg) => warnings.push(msg)
    };

    const mongo = await MongoMemoryServer.create();
    const conn = await mongoose.createConnection(mongo.getUri()).asPromise();

    try {
        const billModel = new PaymentBillModel(conn, logger, []);
        const transHisModel = new TransHisModel(conn, logger, []);

        const handler = new GetPaymentBillExportAuxiliaryHandler({
            models: { PaymentBillModel: billModel },
            logger
        });

        const oldDate = new Date("2025-01-15T00:00:00.000Z");
        const nowDate = new Date("2026-11-15T10:00:00.000Z");
        const makeBill = (id, mtId, createdAt) => ({
            _id: id,
            trackingId: `TRK-${id}`,
            state: "PAID",
            expireTime: createdAt,
            merchantTransId: mtId,
            amount: 10000,
            paidAmount: 10000,
            merchantInfo: { id: 1, email: "m@x.com" },
            item: { name: "Item" },
            embedData: { transactionType: "RADA.PLATFORM_FEE" },
            isDelete: false,
            createdAt,
            lastUpdatedAt: createdAt
        });

        // 1,005 old bills from 2025 + 2 current bills from Nov 2026
        const docs = [];
        for (let i = 1; i <= 1005; i++) {
            docs.push(makeBill(i, `ORD-2025-${String(i).padStart(4, "0")}`, oldDate));
        }
        docs.push(makeBill(9001, "ORD-2026-9001", nowDate));
        docs.push(makeBill(9002, "ORD-2026-9002", nowDate));
        await billModel.model.insertMany(docs);

        await transHisModel.model.collection.insertMany([
            {
                transId: "T-NOV-9001",
                cdFlow: "COLLECTION",
                bizType: "PARTNER_PAYMENT",
                status: "SUCCESS",
                value: 10000,
                isDelete: false,
                createdAt: nowDate,
                updatedAt: nowDate,
                info: { billId: 9001, fee: 0 }
            },
            {
                transId: "T-NOV-9002",
                cdFlow: "COLLECTION",
                bizType: "PARTNER_PAYMENT",
                status: "SUCCESS",
                value: 20000,
                isDelete: false,
                createdAt: nowDate,
                updatedAt: nowDate,
                info: { billId: "9002", fee: 0 }
            }
        ]);

        const config = await Pure.getConfig(
            {
                dateFr: "2026-11-01T00:00:00.000Z",
                dateTo: "2026-11-20T00:00:00.000Z",
                merchantTransId: "ord"
            },
            "vi",
            (q) => handler.execute(q, {}, {})
        );

        const inList = config.query.filter.$and[0]["info.billId"].$in;
        const matchedTrans = await transHisModel.model.collection.find(config.query.filter).toArray();

        // Check buildSubQueryParams precision & CastError on real Mongoose _id: Number
        const built = config.buildSubQueryParams([
            { info: { billId: 9001 } },
            { info: { billId: "   " } },
            { info: { billId: "9007199254740993" } },
            { info: { billId: "x1" } }
        ]);

        let castErrorName = null;
        let castErrorMsg = null;
        try {
            await handler.execute(new GetPaymentBillExportAuxiliaryQuery(built), {}, {});
        } catch (err) {
            castErrorName = err.name;
            castErrorMsg = err.message;
        }

        console.log(JSON.stringify({
            defaultLimit: DEFAULT_BILL_LOOKUP_LIMIT,
            inListLength: inList.length,
            contains9001: inList.includes(9001),
            contains9002: inList.includes(9002),
            exportedTransInNov2026: matchedTrans.length,
            warnCount: warnings.length,
            builtBillIds: built.billIds,
            castErrorOnRealModel: { name: castErrorName, message: castErrorMsg }
        }, null, 2));
    } finally {
        await conn.close();
        await mongo.stop();
    }
})();
