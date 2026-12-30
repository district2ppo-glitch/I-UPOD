import type { SupabaseClient } from '@supabase/supabase-js';
import { randomInt } from 'node:crypto';
import type { CoupleRecord } from '../../src/types';
import { buildCoupleRowPayload, mapCoupleFromRow } from './mappers.js';

export type AtomicCoupleTransformResult =
  | { ok: true; updatedCouple: CoupleRecord }
  | { ok: false; status: number; body: Record<string, any> };

/**
 * Generates a cryptographically random 4-digit office PIN distinct from `avoidPin`.
 */
export function generateServerOfficePin(avoidPin?: string): string {
  for (let i = 0; i < 20; i++) {
    const candidate = String(randomInt(1000, 10000));
    if (!avoidPin || candidate !== avoidPin) return candidate;
  }
  return String(randomInt(1000, 10000));
}

/**
 * Optimistic-concurrency read-modify-write helper for the `couples` table.
 * Prevents simultaneous Groom + Bride submissions or concurrent staff PIN updates
 * from overwriting each other's JSONB `questionnaire_responses` payload.
 */
export async function updateCoupleAtomically(
  admin: SupabaseClient,
  coupleId: string,
  transform: (
    latestCouple: CoupleRecord,
    latestRow: any
  ) => Promise<AtomicCoupleTransformResult> | AtomicCoupleTransformResult,
  maxAttempts = 5
): Promise<
  | { ok: true; couple: CoupleRecord }
  | { ok: false; status: number; body: Record<string, any> }
> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const { data: latestRow, error: fetchErr } = await admin
      .from('couples')
      .select('*')
      .eq('id', coupleId)
      .single();

    if (fetchErr || !latestRow) {
      return {
        ok: false,
        status: 404,
        body: { error: fetchErr?.message || 'Couple record not found.' },
      };
    }

    const latestCouple = mapCoupleFromRow(latestRow);
    const transformed = await transform(latestCouple, latestRow);
    if (!transformed.ok) {
      return transformed;
    }

    const payload = buildCoupleRowPayload(transformed.updatedCouple);
    if (latestRow.updated_at && payload.updated_at === latestRow.updated_at) {
      const parsedMs = Date.parse(String(latestRow.updated_at));
      payload.updated_at = new Date(
        (Number.isFinite(parsedMs) ? parsedMs : Date.now()) + 1
      ).toISOString();
    }

    let updateQuery = admin.from('couples').update(payload).eq('id', coupleId);
    updateQuery = latestRow.updated_at
      ? updateQuery.eq('updated_at', latestRow.updated_at)
      : updateQuery.is('updated_at', null);

    const { data: updatedRows, error: saveErr } = await updateQuery.select('id, updated_at');
    if (saveErr) {
      throw new Error(saveErr.message);
    }

    if (Array.isArray(updatedRows) && updatedRows.length === 1) {
      return {
        ok: true,
        couple: {
          ...transformed.updatedCouple,
          updatedAt: updatedRows[0]?.updated_at || payload.updated_at,
        },
      };
    }

    // Another concurrent write committed first; wait briefly with jitter and retry against fresh row
    if (attempt < maxAttempts) {
      const delayMs = 25 + attempt * 20 + randomInt(0, 25);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  return {
    ok: false,
    status: 409,
    body: {
      error:
        'Another update happened at the exact same moment. Please tap submit once more to save cleanly.',
    },
  };
}
