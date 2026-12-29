import {
  apiNotConfiguredResponse,
  getSupabaseAdmin,
  getSupabaseServerUrl,
} from '../_lib/supabaseAdmin.js';
import {
  buildClearSessionCookieHeader,
  refreshSessionCookieHeader,
  verifySessionFromRequest,
} from '../_lib/session.js';
import { emitMetric } from '../_lib/metrics.js';

interface TableStorageMetric {
  name: string;
  rowCount: number;
  totalBytes: number;
  tableBytes: number;
  indexBytes: number;
  toastBytes: number;
}

interface BucketStorageMetric {
  id: string;
  name: string;
  isPublic: boolean;
  fileCount: number;
  totalBytes: number;
}

function utf8ByteLength(value: unknown): number {
  if (value === null || value === undefined) return 0;
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return Buffer.byteLength(text || '', 'utf8');
}

function estimatePayloadBytes(rows: unknown[]): number {
  let bytes = 0;
  for (const row of rows) {
    bytes += utf8ByteLength(row);
  }
  return bytes;
}

function extractProjectRef(url: string): string {
  const match = /^https?:\/\/([a-z0-9-]+)\.supabase\.co/i.exec(url.trim());
  return match ? match[1] : 'supabase';
}

export async function GET(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const admin = getSupabaseAdmin();
  if (!admin) return apiNotConfiguredResponse();

  const verification = verifySessionFromRequest(request);
  if (!verification.valid || !verification.payload) {
    return Response.json(
      {
        success: false,
        error:
          verification.expiredReason === 'idle'
            ? 'Signed out automatically after 60 minutes of inactivity.'
            : 'Authentication required. Please sign in.',
        code: 'UNAUTHORIZED',
      },
      {
        status: 401,
        headers: {
          'Set-Cookie': buildClearSessionCookieHeader(request),
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  try {
    // Strictly enforce Super Admin role against live database record
    const { data: userRow, error: userErr } = await admin
      .from('users')
      .select('id, role')
      .eq('id', verification.payload.uid)
      .maybeSingle();

    if (userErr) throw new Error(userErr.message);
    if (!userRow || userRow.role !== 'super_admin') {
      emitMetric('staff_storage_check_status', 1, { status: 'forbidden' });
      return Response.json(
        {
          success: false,
          error: 'Forbidden: Supabase storage monitoring is restricted to Super Admin.',
          code: 'FORBIDDEN',
        },
        {
          status: 403,
          headers: { 'Cache-Control': 'no-store' },
        }
      );
    }

    // Run exact Postgres RPC (if Migration 006 is applied) + live table breakdown in parallel
    const dbPingStart = performance.now();
    const [rpcRes, muniRes, userAllRes, counsRes, coupleRes, sessRes, formRes] = await Promise.all([
      admin.rpc('get_supabase_storage_stats'),
      admin.from('municipalities').select('*'),
      admin.from('users').select('*'),
      admin.from('counselors').select('*'),
      admin.from('couples').select('*'),
      admin.from('sessions').select('*'),
      admin.from('questionnaire_configs').select('*'),
    ]);
    const dbLatencyMs = Math.max(1, Math.round(performance.now() - dbPingStart));

    if (muniRes.error) throw new Error(muniRes.error.message);
    if (userAllRes.error) throw new Error(userAllRes.error.message);
    if (counsRes.error) throw new Error(counsRes.error.message);
    if (coupleRes.error) throw new Error(coupleRes.error.message);
    if (sessRes.error) throw new Error(sessRes.error.message);
    if (formRes.error) throw new Error(formRes.error.message);

    const muniRows = muniRes.data || [];
    const userRows = userAllRes.data || [];
    const counsRows = counsRes.data || [];
    const coupleRows = coupleRes.data || [];
    const sessRows = sessRes.data || [];
    const formRows = formRes.data || [];

    // Compute live vs sandbox footprint & embedded base64/snapshot media breakdown
    let liveCouplesCount = 0;
    let sandboxCouplesCount = 0;
    let liveCouplesBytes = 0;
    let sandboxCouplesBytes = 0;
    let printedSnapshotsBytes = 0;

    for (const row of coupleRows as any[]) {
      const qr = row.questionnaire_responses || {};
      const cert = row.certificate || {};
      const isSbx = Boolean(
        qr._isSandbox ||
          String(row.registration_no || '')
            .trim()
            .toUpperCase()
            .startsWith('SBX-') ||
          cert.isSandbox ||
          cert.orientationCertificate?.isSandbox ||
          cert.counselingCertificate?.isSandbox
      );
      const rowBytes = utf8ByteLength(row);
      if (isSbx) {
        sandboxCouplesCount += 1;
        sandboxCouplesBytes += rowBytes;
      } else {
        liveCouplesCount += 1;
        liveCouplesBytes += rowBytes;
      }

      if (cert && typeof cert === 'object') {
        if (cert.printedSnapshot) printedSnapshotsBytes += utf8ByteLength(cert.printedSnapshot);
        if (cert.orientationCertificate?.printedSnapshot) {
          printedSnapshotsBytes += utf8ByteLength(cert.orientationCertificate.printedSnapshot);
        }
        if (cert.counselingCertificate?.printedSnapshot) {
          printedSnapshotsBytes += utf8ByteLength(cert.counselingCertificate.printedSnapshot);
        }
      }
    }

    let liveSessionsCount = 0;
    let sandboxSessionsCount = 0;
    let sandboxSessionsBytes = 0;
    for (const s of sessRows as any[]) {
      const code = String(s.session_code || '')
        .trim()
        .toUpperCase();
      if (code.startsWith('SBX-')) {
        sandboxSessionsCount += 1;
        sandboxSessionsBytes += utf8ByteLength(s);
      } else {
        liveSessionsCount += 1;
      }
    }

    let inlineLogosBytes = 0;
    for (const m of muniRows as any[]) {
      if (typeof m.logo_url === 'string' && m.logo_url.startsWith('data:')) {
        inlineLogosBytes += utf8ByteLength(m.logo_url);
      }
      const design = m.certificate_design;
      if (design && Array.isArray(design.additionalLogoUrls)) {
        for (const u of design.additionalLogoUrls) {
          if (typeof u === 'string' && u.startsWith('data:')) {
            inlineLogosBytes += utf8ByteLength(u);
          }
        }
      }
    }

    let counselorAvatarsBytes = 0;
    for (const c of counsRows as any[]) {
      const photo = c.photo_url || c.avatar_url;
      if (typeof photo === 'string' && photo.startsWith('data:')) {
        counselorAvatarsBytes += utf8ByteLength(photo);
      }
    }

    const fallbackTables: TableStorageMetric[] = [
      {
        name: 'couples',
        rowCount: coupleRows.length,
        totalBytes: estimatePayloadBytes(coupleRows),
        tableBytes: estimatePayloadBytes(coupleRows),
        indexBytes: 0,
        toastBytes: 0,
      },
      {
        name: 'municipalities',
        rowCount: muniRows.length,
        totalBytes: estimatePayloadBytes(muniRows),
        tableBytes: estimatePayloadBytes(muniRows),
        indexBytes: 0,
        toastBytes: 0,
      },
      {
        name: 'questionnaire_configs',
        rowCount: formRows.length,
        totalBytes: estimatePayloadBytes(formRows),
        tableBytes: estimatePayloadBytes(formRows),
        indexBytes: 0,
        toastBytes: 0,
      },
      {
        name: 'counselors',
        rowCount: counsRows.length,
        totalBytes: estimatePayloadBytes(counsRows),
        tableBytes: estimatePayloadBytes(counsRows),
        indexBytes: 0,
        toastBytes: 0,
      },
      {
        name: 'sessions',
        rowCount: sessRows.length,
        totalBytes: estimatePayloadBytes(sessRows),
        tableBytes: estimatePayloadBytes(sessRows),
        indexBytes: 0,
        toastBytes: 0,
      },
      {
        name: 'users',
        rowCount: userRows.length,
        totalBytes: estimatePayloadBytes(userRows),
        tableBytes: estimatePayloadBytes(userRows),
        indexBytes: 0,
        toastBytes: 0,
      },
    ].sort((a, b) => b.totalBytes - a.totalBytes);

    const exactRowCounts = new Map<string, number>([
      ['couples', coupleRows.length],
      ['municipalities', muniRows.length],
      ['questionnaire_configs', formRows.length],
      ['counselors', counsRows.length],
      ['sessions', sessRows.length],
      ['users', userRows.length],
    ]);

    let telemetryMode: 'exact_postgres' | 'estimated_payload' = 'estimated_payload';
    let databaseBytes = fallbackTables.reduce((acc, t) => acc + t.totalBytes, 0);
    let publicSchemaBytes = databaseBytes;
    let tables: TableStorageMetric[] = fallbackTables;
    let storageBuckets: BucketStorageMetric[] = [];
    let rpcErrorNote: string | null = null;

    if (!rpcRes.error && rpcRes.data && typeof rpcRes.data === 'object') {
      const rpcData = rpcRes.data as any;
      telemetryMode = 'exact_postgres';
      databaseBytes = Number(rpcData.databaseBytes || 0);
      publicSchemaBytes = Number(rpcData.publicSchemaBytes || 0);
      if (Array.isArray(rpcData.tables)) {
        tables = rpcData.tables.map((t: any) => ({
          name: String(t.name || ''),
          rowCount: exactRowCounts.has(String(t.name))
            ? exactRowCounts.get(String(t.name))!
            : Number(t.rowCount || 0),
          totalBytes: Number(t.totalBytes || 0),
          tableBytes: Number(t.tableBytes || 0),
          indexBytes: Number(t.indexBytes || 0),
          toastBytes: Number(t.toastBytes || 0),
        }));
      }
      if (Array.isArray(rpcData.storageBuckets)) {
        storageBuckets = rpcData.storageBuckets.map((b: any) => ({
          id: String(b.id || b.name || ''),
          name: String(b.name || b.id || ''),
          isPublic: Boolean(b.isPublic),
          fileCount: Number(b.fileCount || 0),
          totalBytes: Number(b.totalBytes || 0),
        }));
      }
    } else {
      rpcErrorNote = rpcRes.error?.message || 'Storage telemetry RPC not installed yet.';
      // Fallback: inspect Supabase Storage buckets via Storage Admin API
      try {
        const { data: bucketsData } = await admin.storage.listBuckets();
        if (Array.isArray(bucketsData)) {
          storageBuckets = await Promise.all(
            bucketsData.map(async (b) => {
              let fileCount = 0;
              let totalBytes = 0;
              try {
                const { data: files } = await admin.storage.from(b.name).list('', { limit: 1000 });
                if (Array.isArray(files)) {
                  for (const f of files) {
                    if (f.id) {
                      fileCount += 1;
                      const sizeVal = Number((f.metadata as any)?.size || 0);
                      if (Number.isFinite(sizeVal)) totalBytes += sizeVal;
                    }
                  }
                }
              } catch {
                // Keep zero if bucket cannot be listed
              }
              return {
                id: b.id,
                name: b.name,
                isPublic: Boolean(b.public),
                fileCount,
                totalBytes,
              };
            })
          );
        }
      } catch {
        storageBuckets = [];
      }
    }

    const fileStorageBytes = storageBuckets.reduce((acc, b) => acc + b.totalBytes, 0);
    const fileStorageCount = storageBuckets.reduce((acc, b) => acc + b.fileCount, 0);
    const totalRecords =
      coupleRows.length +
      muniRows.length +
      formRows.length +
      counsRows.length +
      sessRows.length +
      userRows.length;
    const avgCoupleBytes =
      coupleRows.length > 0
        ? Math.round((liveCouplesBytes + sandboxCouplesBytes) / coupleRows.length)
        : 0;

    emitMetric('staff_storage_check_duration_ms', Math.round(performance.now() - startedAt), {
      mode: telemetryMode,
    });
    emitMetric('staff_storage_check_status', 1, { status: 'ok' });

    const headers: Record<string, string> = {
      'Cache-Control': 'no-store',
    };
    const refreshedCookie = refreshSessionCookieHeader(request, verification.payload);
    if (refreshedCookie) {
      headers['Set-Cookie'] = refreshedCookie;
    }

    return Response.json(
      {
        success: true,
        data: {
          projectRef: extractProjectRef(getSupabaseServerUrl()),
          measuredAt: new Date().toISOString(),
          dbLatencyMs,
          telemetryMode,
          rpcErrorNote,
          databaseBytes,
          publicSchemaBytes,
          systemOverheadBytes: Math.max(0, databaseBytes - publicSchemaBytes),
          fileStorageBytes,
          fileStorageCount,
          totalRecords,
          avgCoupleBytes,
          tables,
          storageBuckets,
          breakdown: {
            liveCouplesCount,
            sandboxCouplesCount,
            liveCouplesBytes,
            sandboxCouplesBytes,
            liveSessionsCount,
            sandboxSessionsCount,
            sandboxSessionsBytes,
            printedSnapshotsBytes,
            inlineLogosBytes,
            counselorAvatarsBytes,
          },
        },
      },
      { headers }
    );
  } catch (err: any) {
    emitMetric('staff_storage_check_status', 1, { status: 'error' });
    return Response.json(
      {
        success: false,
        error: err?.message || 'Failed to measure Supabase storage usage.',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
