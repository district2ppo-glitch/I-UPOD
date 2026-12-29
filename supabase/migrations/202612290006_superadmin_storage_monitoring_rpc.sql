-- ============================================================================
-- Migration 006: Super Admin Supabase Storage Monitoring RPC
-- Project: i-UPOD (Iloilo Unified PMOC Online Database)
--
-- Purpose:
--   Exposes exact PostgreSQL database disk size (pg_database_size),
--   per-table data/index/TOAST sizes (pg_total_relation_size), and
--   Supabase File Storage bucket usage (storage.buckets / storage.objects)
--   exclusively to the server-side `service_role` key.
--
-- Security:
--   - Explicit REVOKE from PUBLIC, anon, and authenticated.
--   - Granted ONLY to `service_role` (called by /api/staff/storage after
--     verifying an active Super Admin session cookie).
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.get_supabase_storage_stats()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, storage
AS $$
DECLARE
  v_db_bytes bigint := 0;
  v_public_bytes bigint := 0;
  v_tables jsonb := '[]'::jsonb;
  v_buckets jsonb := '[]'::jsonb;
BEGIN
  SELECT pg_database_size(current_database()) INTO v_db_bytes;

  SELECT
    COALESCE(SUM(pg_total_relation_size(c.oid)), 0),
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'name', c.relname,
          'rowCount', COALESCE(s.n_live_tup, GREATEST(c.reltuples::bigint, 0)),
          'totalBytes', pg_total_relation_size(c.oid),
          'tableBytes', pg_relation_size(c.oid),
          'indexBytes', pg_indexes_size(c.oid),
          'toastBytes', GREATEST(
            pg_total_relation_size(c.oid) - pg_relation_size(c.oid) - pg_indexes_size(c.oid),
            0
          )
        )
        ORDER BY pg_total_relation_size(c.oid) DESC
      ),
      '[]'::jsonb
    )
  INTO v_public_bytes, v_tables
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  LEFT JOIN pg_catalog.pg_stat_user_tables s ON s.relid = c.oid
  WHERE n.nspname = 'public'
    AND c.relkind = 'r';

  BEGIN
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', b.id,
          'name', b.name,
          'isPublic', b.public,
          'fileCount', COALESCE(o.file_count, 0),
          'totalBytes', COALESCE(o.total_bytes, 0)
        )
        ORDER BY COALESCE(o.total_bytes, 0) DESC, b.name ASC
      ),
      '[]'::jsonb
    )
    INTO v_buckets
    FROM storage.buckets b
    LEFT JOIN (
      SELECT
        bucket_id,
        COUNT(*)::bigint AS file_count,
        COALESCE(
          SUM(
            CASE
              WHEN (metadata->>'size') ~ '^[0-9]+$' THEN (metadata->>'size')::bigint
              ELSE 0
            END
          ),
          0
        )::bigint AS total_bytes
      FROM storage.objects
      GROUP BY bucket_id
    ) o ON o.bucket_id = b.id;
  EXCEPTION WHEN OTHERS THEN
    v_buckets := '[]'::jsonb;
  END;

  RETURN jsonb_build_object(
    'databaseBytes', v_db_bytes,
    'publicSchemaBytes', v_public_bytes,
    'tables', v_tables,
    'storageBuckets', v_buckets,
    'measuredAt', NOW()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_supabase_storage_stats() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_supabase_storage_stats() FROM anon;
REVOKE ALL ON FUNCTION public.get_supabase_storage_stats() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.get_supabase_storage_stats() TO service_role;

COMMIT;
