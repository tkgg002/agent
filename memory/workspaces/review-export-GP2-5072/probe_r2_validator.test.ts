import { vi, it, expect } from "vitest";
vi.mock("@goopay/goopay-library/defined/biz-classification", () => ({
  PARTY_TYPE: { MERCHANT: "MERCHANT", WALLET_USER: "WALLET_USER" },
  CD_FLOW: { DISBURSEMENT: "DISBURSEMENT" }
}));
vi.mock("@goopay/goopay-library/pkg", () => ({ ok: (v: any) => v, err: (e: any) => e, join: () => null, fromAsync: async (f: any) => f() }));
import { validate, getConfig } from "../../../logics/export/trans-his/partner-disbursement-trans-export.pure";

const run = (p: any) => { try { validate(p, "vi"); return "ACCEPTED"; } catch (e: any) { return "REJECTED:" + String(e.message).slice(0, 60); } };
const today = new Date(); const d = (n: number) => new Date(today.getTime() - n * 86400000).toISOString();

it("probe validator", () => {
  console.log("PROBE reversed range (dateFr=-1d, dateTo=-10d):", run({ dateFr: d(1), dateTo: d(10) }));
  console.log("PROBE 32-day range:", run({ dateFr: d(40), dateTo: d(8) }));
  console.log("PROBE normal range:", run({ dateFr: d(5), dateTo: d(1) }));
  console.log("PROBE garbage date:", run({ dateFr: "xx", dateTo: d(1) }));
  const cfg: any = getConfig({ dateFr: "2026-11-01", dateTo: "2026-11-30" } as any, { payerMerchantId: null, merchantInfoId: null });
  console.log("PROBE date-only -> criteria:", cfg.query.criteria.dateFr.toISOString(), cfg.query.criteria.dateTo.toISOString());
  console.log("PROBE chunkSize/maxRecords:", cfg.chunkSize, cfg.maxRecords);
  expect(true).toBe(true);
});
