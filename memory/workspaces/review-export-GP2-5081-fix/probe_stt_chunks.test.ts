import { describe, it, expect } from "vitest";
import { PartnerCollectionTransExport } from "../../logics/export/trans-his/partner-collection-trans.export";
describe("probe STT across chunks", () => {
    it("one processor instance numbers rows continuously across 3 chunks and restarts for a new job", () => {
        const mk = () => new PartnerCollectionTransExport({ params: {}, meta: { langCode: "vi" }, broker: {} } as any, {} as any, {} as any);
        const p: any = mk();
        const stt: any[] = [];
        for (let chunk = 0; chunk < 3; chunk++) for (let i = 0; i < 500; i++) stt.push(p.transformRow({ transId: `T${chunk}-${i}`, status: "SUCCESS" }, "vi")[0]);
        expect(stt[0]).toBe(1); expect(stt[1499]).toBe(1500);
        expect(new Set(stt).size).toBe(1500);
        expect((mk() as any).transformRow({ transId: "X" }, "vi")[0]).toBe(1);
    });
});
