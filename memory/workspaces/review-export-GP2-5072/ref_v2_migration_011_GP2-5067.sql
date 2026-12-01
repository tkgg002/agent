-- Classification of trans-his rows for the CMS screens by business domain (GP2-5154): eight nullable TEXT columns on transaction_history
-- (biz_domain, biz_type, cd_flow, sender_party_type, receiver_party_type, sender_merchant_id, connector_code, merchant_trans_id) and two
-- partial indexes for the screen lists.
--
-- 1. The columns: no default, so adding them is a catalog change only (no table rewrite, no row is touched); every existing row reads NULL,
--    which the service answers as "not classified". Safe to re-run (ADD COLUMN IF NOT EXISTS). The first five are not backfilled: rows written
--    before the writers carry the values stay NULL. sender_merchant_id, connector_code and merchant_trans_id are the service's copies of
--    sender.merchantId (the payer of an IBFT disbursement row), the lower-cased info.connector (else info.bankConnector) and
--    info.merchantTransId, for the Chi hộ filters; the service rewrites the last two whenever info changes. The UPDATE fills the three on
--    the classified rows (cd_flow set) where they differ from the payload, so it can run again at any time.
-- 2. idx_th_cd_flow_created_at_id: the Chi hộ / Thu hộ screens (cd_flow = ..., newest first). Partial on the classified rows that are not
--    deleted, and INCLUDE (status, biz_type, channel_id, service_code, sender_party_type, merchant_info_id, sender_merchant_id,
--    connector_code, merchant_trans_id) so a screen counts and filters by every one of its filters from the index alone.
-- 3. idx_th_reserve_movement_created_at_id: the Biến động khoản đảm bảo screen (trans_type PARTNER_RESERVE / PARTNER_RESERVE_RELEASE,
--    newest first). Partial on exactly the screen's condition, so a page stops at its first rows; INCLUDE (status) for the status filter.
--
-- ORDER OF DEPLOYMENT. With CLASSIFICATION_COLUMNS=false (or unset) the service neither reads nor writes the columns and starts with or
-- without them; with CLASSIFICATION_COLUMNS=true it writes and filters them and refuses to start until all eight columns exist. So: apply
-- this migration, deploy, then set CLASSIFICATION_COLUMNS=true and restart. An environment where the flag is already on: apply this
-- migration before deploying, and run it once more after the deploy, so the UPDATE fills the rows the previous version wrote meanwhile.
-- The service does not check the two indexes: without them (or with one INVALID) the screens still answer, only slower.
--
-- LOCK. ALTER TABLE takes ACCESS EXCLUSIVE on transaction_history and queues behind any running transaction, and every query then queues
-- behind it. The SET below makes it give up after 2 s instead of stalling the table; if it fails with "canceling statement due to lock
-- timeout", nothing was changed: run the file again (a few times, at a quiet moment). The setting lasts for the session only.
--
-- RUNNING IT ON A LARGE LIVE TABLE. CREATE INDEX CONCURRENTLY cannot run inside a transaction block, and psql -f runs a file without wrapping
-- it, so: psql -v ON_ERROR_STOP=1 -f migrations/011_transaction_history_classification.sql. Each index builds without blocking writes (one
-- scan of transaction_history each) and takes only SHARE UPDATE EXCLUSIVE; under the same 2 s lock timeout a build that cannot start gives
-- up and nothing is built: run the file again at a quieter moment. Every statement is IF NOT EXISTS, so after a failure just run the file
-- again.
--
-- RECOVERY FROM AN INVALID INDEX. A build that fails after it started (cancelled, deadlock, out of disk) can leave the index INVALID, and
-- IF NOT EXISTS skips an index that exists even when it is invalid. An environment that ran an earlier version of this file has the same
-- names with an older definition (idx_th_cd_flow_created_at_id without merchant_trans_id) or an index this
-- file no longer creates (idx_th_trans_type_created_at_id). Find them and rebuild:
--   SELECT c.relname FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
--    WHERE c.relname IN ('idx_th_cd_flow_created_at_id', 'idx_th_reserve_movement_created_at_id') AND NOT (i.indisvalid AND i.indisready);
--   SELECT pg_get_indexdef('public.idx_th_cd_flow_created_at_id'::regclass);   -- must end with
--     INCLUDE (status, biz_type, channel_id, service_code, sender_party_type, merchant_info_id, sender_merchant_id, connector_code, merchant_trans_id)
--   DROP INDEX CONCURRENTLY public.<name>;   -- then run this file again
--   DROP INDEX CONCURRENTLY IF EXISTS public.idx_th_trans_type_created_at_id;
-- An INVALID index is never used by queries but it still costs write time: drop it.
SET lock_timeout = '2s';

ALTER TABLE public.transaction_history
    ADD COLUMN IF NOT EXISTS biz_domain TEXT,
    ADD COLUMN IF NOT EXISTS biz_type TEXT,
    ADD COLUMN IF NOT EXISTS cd_flow TEXT,
    ADD COLUMN IF NOT EXISTS sender_party_type TEXT,
    ADD COLUMN IF NOT EXISTS receiver_party_type TEXT,
    ADD COLUMN IF NOT EXISTS sender_merchant_id TEXT,
    ADD COLUMN IF NOT EXISTS connector_code TEXT,
    ADD COLUMN IF NOT EXISTS merchant_trans_id TEXT;

UPDATE public.transaction_history AS core
    SET sender_merchant_id = derived.sender_merchant_id,
        connector_code = derived.connector_code,
        merchant_trans_id = derived.merchant_trans_id
    FROM (
        SELECT payload.transaction_history_id AS id,
            CASE WHEN jsonb_typeof(payload.sender -> 'merchantId') = 'string' THEN NULLIF(payload.sender ->> 'merchantId', '') END AS sender_merchant_id,
            lower(COALESCE(
                CASE WHEN jsonb_typeof(payload.info -> 'connector') = 'string' THEN NULLIF(payload.info ->> 'connector', '') END,
                CASE WHEN jsonb_typeof(payload.info -> 'bankConnector') = 'string' THEN NULLIF(payload.info ->> 'bankConnector', '') END
            )) AS connector_code,
            CASE WHEN jsonb_typeof(payload.info -> 'merchantTransId') = 'string' THEN NULLIF(payload.info ->> 'merchantTransId', '') END AS merchant_trans_id
        FROM public.transaction_history_payload AS payload
    ) AS derived
    WHERE derived.id = core.id
        AND core.cd_flow IS NOT NULL
        AND (core.sender_merchant_id, core.connector_code, core.merchant_trans_id)
            IS DISTINCT FROM (derived.sender_merchant_id, derived.connector_code, derived.merchant_trans_id);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_th_cd_flow_created_at_id
    ON public.transaction_history (cd_flow, created_at DESC NULLS LAST, id DESC)
    INCLUDE (status, biz_type, channel_id, service_code, sender_party_type, merchant_info_id, sender_merchant_id, connector_code,
        merchant_trans_id)
    WHERE cd_flow IS NOT NULL AND is_delete IS DISTINCT FROM TRUE;

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_th_reserve_movement_created_at_id
    ON public.transaction_history (created_at DESC NULLS LAST, id DESC) INCLUDE (status)
    WHERE trans_type IN ('PARTNER_RESERVE', 'PARTNER_RESERVE_RELEASE') AND is_delete IS DISTINCT FROM TRUE;
