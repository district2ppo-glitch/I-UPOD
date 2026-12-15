import { supabase, isSupabaseConfigured } from './supabase';
import {
  CertificateDesign,
  Counselor,
  CoupleRecord,
  FormQuestionField,
  FormTemplate,
  Municipality,
  PMOCSession,
  User,
  UserRole,
} from '../types';
import { doAnswersMatch } from '../utils/pmocUtils';

export const DEFAULT_CERTIFICATE_DESIGN: CertificateDesign = {
  headerCountry: 'Republic of the Philippines',
  provinceLine: 'Province of Iloilo',
  municipalityTitle: 'Municipality',
  officeLine: 'Office of the Municipal Population Officer · PMOC Team',
  certificateTitle: 'Certificate of Compliance',
  certificateSubtitle: 'Pre-Marriage Orientation and Counseling (PMOC)',
  bodyStatement:
    'This certifies that the contracting parties named below have duly completed the mandatory Pre-Marriage Orientation and Counseling Program pursuant to Executive Order No. 209 (The Family Code of the Philippines) and Joint Memorandum Circular No. 1, Series of 2018.',
  legalBasisText: 'Issued in compliance with Articles 14, 15 & 16 of the Family Code of the Philippines.',
  validityNotice: 'Valid for Marriage License Application within the Municipality of issuance.',
  borderStyle: 'classic_double',
  accentColor: '#0f294a',
  showLogoWatermark: true,
  showVerificationCode: true,
  signatory1Name: 'Authorized PMOC Counselor',
  signatory1Title: 'Lead Accredited PMOC Counselor',
  signatory2Name: 'Municipal Population Officer',
  signatory2Title: 'PMOC Focal Person',
  signatory3Name: 'Municipal Civil Registrar',
  signatory3Title: 'Office of the Local Civil Registrar',
};

export interface RemoteState {
  municipalities: Municipality[];
  users: User[];
  counselors: Counselor[];
  couples: CoupleRecord[];
  sessions: PMOCSession[];
  forms: FormTemplate[];
  superAdminIconUrl?: string;
}

function mapMunicipalityFromRow(row: any): Municipality {
  const design = row.print_template && typeof row.print_template === 'object'
    ? { ...DEFAULT_CERTIFICATE_DESIGN, ...row.print_template }
    : {
        ...DEFAULT_CERTIFICATE_DESIGN,
        municipalityTitle: `Municipality of ${row.name}`,
      };

  return {
    id: row.id,
    name: row.name,
    province: row.province || 'Iloilo',
    district: row.congressional_district || '2nd Congressional District',
    hallAddress: row.municipal_hall_address || '',
    contactNumber: row.contact_number || '',
    logoUrl: row.logo_url || undefined,
    certificateDesign: design,
    createdAt: row.created_at || new Date().toISOString(),
  };
}

const VALID_ROLES: UserRole[] = [
  'super_admin',
  'province_manager',
  'district_supervisor',
  'municipal_encoder',
  'municipal_assistant',
];

function mapUserFromRow(row: any): User {
  const role: UserRole = VALID_ROLES.includes(row.role) ? row.role : 'municipal_encoder';
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    username: row.username || row.email,
    role,
    municipalityId: row.municipality_id || 'all',
    designation: row.designation || 'Municipal Encoder',
    contactNumber: row.contact_number || '',
    passwordHash: row.password || '',
    status: row.status === 'Suspended' ? 'Suspended' : 'Active',
    createdAt: row.created_at || new Date().toISOString(),
  };
}

function mapCounselorFromRow(row: any): Counselor {
  return {
    id: row.id,
    municipalityId: row.municipality_id,
    name: row.name,
    title: row.title || 'PMOC Counselor',
    department: row.department || 'PPO / PopCom',
    accreditationNumber: row.accreditation_number || '',
    accreditationLevel: row.accreditation_level || 'Level II - Counselor',
    contact: row.contact || '',
    email: row.email || '',
    status: row.status === 'Inactive' ? 'Inactive' : 'Active',
    createdAt: row.created_at || new Date().toISOString(),
  };
}

function mapCoupleFromRow(row: any): CoupleRecord {
  const intakeData = row.questionnaire_responses || {};
  const groomObj = row.groom || {};
  const brideObj = row.bride || {};

  return {
    id: row.id,
    registrationNo: row.registration_no,
    municipalityId: row.municipality_id,
    groomLabel: groomObj.fullName || intakeData.groomName || 'Groom (Pending)',
    brideLabel: brideObj.fullName || intakeData.brideName || 'Bride (Pending)',
    groomAge: typeof groomObj.age === 'number' ? groomObj.age : undefined,
    brideAge: typeof brideObj.age === 'number' ? brideObj.age : undefined,
    targetWeddingDate: row.target_wedding_date || undefined,
    scheduledSessionId: row.scheduled_session_id || undefined,
    status: row.status || 'Pending Partner Input',
    intake: {
      groomName: intakeData.groomName || groomObj.fullName || '',
      brideName: intakeData.brideName || brideObj.fullName || '',
      groomSubmittedAt: intakeData.groomSubmittedAt,
      brideSubmittedAt: intakeData.brideSubmittedAt,
      groomAnswers: intakeData.groomAnswers || {},
      brideAnswers: intakeData.brideAnswers || {},
      resolutions: intakeData.resolutions || {},
      counselorNotes: intakeData.counselorNotes,
      recommendedMethod: intakeData.recommendedMethod,
      part2Unlocked: Boolean(intakeData.part2Unlocked),
      part2UnlockedAt: intakeData.part2UnlockedAt,
      part2UnlockedBy: intakeData.part2UnlockedBy,
      part2GroomPin: intakeData.part2GroomPin,
      part2BridePin: intakeData.part2BridePin,
      part2GroomSubmittedAt: intakeData.part2GroomSubmittedAt,
      part2BrideSubmittedAt: intakeData.part2BrideSubmittedAt,
      part2GroomVia: intakeData.part2GroomVia,
      part2BrideVia: intakeData.part2BrideVia,
      part2GroomAnswers: intakeData.part2GroomAnswers || {},
      part2BrideAnswers: intakeData.part2BrideAnswers || {},
    },
    certificate: row.certificate || undefined,
    createdAt: row.created_at || row.registration_date || new Date().toISOString(),
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

function mapSessionFromRow(row: any): PMOCSession {
  return {
    id: row.id,
    sessionCode: row.session_code,
    municipalityId: row.municipality_id,
    date: row.date || '',
    startTime: row.start_time || '08:00',
    endTime: row.end_time || '12:00',
    venue: row.venue || '',
    track: row.track || 'Standard Orientation (25+)',
    leadCounselorId: row.lead_counselor_id || '',
    coCounselorIds: Array.isArray(row.co_counselor_ids) ? row.co_counselor_ids : [],
    maxCapacity: row.max_capacity ?? 20,
    enrolledCoupleIds: Array.isArray(row.enrolled_couple_ids) ? row.enrolled_couple_ids : [],
    status: row.status || 'Scheduled',
    notes: row.notes || undefined,
  };
}

function mapFormFromRow(row: any): FormTemplate | null {
  const payload = row.categories;
  if (!payload || typeof payload !== 'object' || payload.isAppBranding) return null;
  return {
    id: row.id,
    title: payload.title || 'PMOC Dual-Party Intake Form',
    description:
      payload.description ||
      'Independent intake form for Bride and Groom with automatic partner matching.',
    municipalityId: payload.municipalityId || 'all',
    updatedAt: row.updated_at || payload.updatedAt || new Date().toISOString(),
    fields: Array.isArray(payload.fields) ? payload.fields : [],
  };
}

export async function fetchAllStateFromSupabase(): Promise<{
  success: boolean;
  data?: RemoteState;
  error?: string;
}> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: 'Supabase is not configured.' };
  }

  try {
    const [muniRes, userRes, counsRes, coupleRes, sessRes, formRes] = await Promise.all([
      supabase.from('municipalities').select('*').order('name'),
      supabase.from('users').select('*').order('created_at'),
      supabase.from('counselors').select('*').order('name'),
      supabase.from('couples').select('*').order('created_at', { ascending: false }),
      supabase.from('sessions').select('*').order('date', { ascending: false }),
      supabase.from('questionnaire_configs').select('*'),
    ]);

    if (muniRes.error) throw new Error(muniRes.error.message);
    if (userRes.error) throw new Error(userRes.error.message);
    if (counsRes.error) throw new Error(counsRes.error.message);
    if (coupleRes.error) throw new Error(coupleRes.error.message);
    if (sessRes.error) throw new Error(sessRes.error.message);
    if (formRes.error) throw new Error(formRes.error.message);

    const brandingRow = (formRes.data || []).find(
      (r: any) => r.id === 'app_branding' || r.categories?.isAppBranding
    );
    const superAdminIconUrl =
      typeof brandingRow?.categories?.superAdminIconUrl === 'string' &&
      brandingRow.categories.superAdminIconUrl.trim()
        ? brandingRow.categories.superAdminIconUrl
        : undefined;

    return {
      success: true,
      data: {
        municipalities: (muniRes.data || []).map(mapMunicipalityFromRow),
        users: (userRes.data || []).map(mapUserFromRow),
        counselors: (counsRes.data || []).map(mapCounselorFromRow),
        couples: (coupleRes.data || []).map(mapCoupleFromRow),
        sessions: (sessRes.data || []).map(mapSessionFromRow),
        forms: (formRes.data || [])
          .map(mapFormFromRow)
          .filter((f): f is FormTemplate => f !== null),
        superAdminIconUrl,
      },
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Failed to fetch data from Supabase.',
    };
  }
}

/**
 * Direct fetch for independent phone / 1-QR intake (?intake=CODE or ?intake=CODE&party=groom|bride).
 * Strips Part 2 answers and raw Part 2 PINs so partner responses and PINs stay strictly confidential.
 */
export async function fetchIntakeBundleByCode(registrationNo: string): Promise<{
  couple: CoupleRecord | null;
  municipality: Municipality | null;
  form: FormTemplate | null;
  error?: string;
}> {
  try {
    const { data: coupleRow, error: cErr } = await supabase
      .from('couples')
      .select('*')
      .eq('registration_no', registrationNo.trim().toUpperCase())
      .maybeSingle();

    if (cErr) return { couple: null, municipality: null, form: null, error: cErr.message };
    if (!coupleRow) {
      return {
        couple: null,
        municipality: null,
        form: null,
        error: `No couple record found for access code "${registrationNo}".`,
      };
    }

    const rawCouple = mapCoupleFromRow(coupleRow);
    // Redact blind Part 2 answers & raw PINs from public phone state
    const couple: CoupleRecord = {
      ...rawCouple,
      intake: {
        ...rawCouple.intake,
        part2GroomPin: undefined,
        part2BridePin: undefined,
        part2GroomAnswers: {},
        part2BrideAnswers: {},
      },
    };

    const [muniRes, formsRes] = await Promise.all([
      supabase
        .from('municipalities')
        .select('*')
        .eq('id', couple.municipalityId)
        .maybeSingle(),
      supabase.from('questionnaire_configs').select('*'),
    ]);

    const municipality = muniRes.data ? mapMunicipalityFromRow(muniRes.data) : null;
    const allForms = (formsRes.data || [])
      .map(mapFormFromRow)
      .filter((f): f is FormTemplate => f !== null);

    const muniForm = allForms.find((f) => f.municipalityId === couple.municipalityId);
    const globalForm = allForms.find((f) => f.municipalityId === 'all') || allForms[0] || null;

    return {
      couple,
      municipality,
      form: muniForm || globalForm,
    };
  } catch (err: any) {
    return {
      couple: null,
      municipality: null,
      form: null,
      error: err?.message || 'Failed to load intake form.',
    };
  }
}

export async function fetchMunicipalityPublic(municipalityId: string): Promise<{
  municipality: Municipality | null;
  error?: string;
}> {
  try {
    const { data, error } = await supabase
      .from('municipalities')
      .select('*')
      .eq('id', municipalityId)
      .maybeSingle();
    if (error) return { municipality: null, error: error.message };
    if (!data) return { municipality: null, error: 'Municipality not found.' };
    return { municipality: mapMunicipalityFromRow(data) };
  } catch (err: any) {
    return { municipality: null, error: err?.message || 'Could not load municipality.' };
  }
}

export async function registerWalkInCoupleRemote(params: {
  municipalityId: string;
  groomName?: string;
  brideName?: string;
  targetWeddingDate?: string;
}): Promise<{ couple?: CoupleRecord; error?: string }> {
  const { municipality, error: muniErr } = await fetchMunicipalityPublic(params.municipalityId);
  if (muniErr || !municipality) {
    return { error: muniErr || 'Invalid municipality.' };
  }

  const prefix = municipality.name.replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase() || 'ILO';
  const randSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
  const regNo = `UPOD-${prefix}-${randSuffix}`;
  const now = new Date().toISOString();

  const newCouple: CoupleRecord = {
    id: `cpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    registrationNo: regNo,
    municipalityId: municipality.id,
    groomLabel: params.groomName?.trim() || 'Groom (Walk-In)',
    brideLabel: params.brideName?.trim() || 'Bride (Walk-In)',
    targetWeddingDate: params.targetWeddingDate || undefined,
    status: 'Pending Partner Input',
    intake: {
      groomName: params.groomName?.trim() || '',
      brideName: params.brideName?.trim() || '',
      groomAnswers: {},
      brideAnswers: {},
      resolutions: {},
    },
    createdAt: now,
    updatedAt: now,
  };

  const { error } = await upsertCoupleRemote(newCouple);
  if (error) return { error };
  return { couple: newCouple };
}

export async function upsertMunicipalityRemote(m: Municipality): Promise<{ error?: string }> {
  const { error } = await supabase.from('municipalities').upsert(
    {
      id: m.id,
      name: m.name,
      province: m.province,
      region: 'Region VI (Western Visayas)',
      congressional_district: m.district,
      municipal_hall_address: m.hallAddress || null,
      contact_number: m.contactNumber || null,
      logo_url: m.logoUrl || null,
      print_template: m.certificateDesign,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
  return error ? { error: error.message } : {};
}

export async function deleteMunicipalityRemote(id: string): Promise<{ error?: string }> {
  const { error } = await supabase.from('municipalities').delete().eq('id', id);
  return error ? { error: error.message } : {};
}

export async function upsertUserRemote(u: User): Promise<{ error?: string }> {
  const { error } = await supabase.from('users').upsert(
    {
      id: u.id,
      name: u.name,
      email: u.email,
      username: u.username,
      role: u.role,
      municipality_id: u.municipalityId,
      designation: u.designation,
      contact_number: u.contactNumber || null,
      password: u.passwordHash,
      status: u.status,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
  return error ? { error: error.message } : {};
}

export async function deleteUserRemote(id: string): Promise<{ error?: string }> {
  const { error } = await supabase.from('users').delete().eq('id', id);
  return error ? { error: error.message } : {};
}

export async function upsertCounselorRemote(c: Counselor): Promise<{ error?: string }> {
  const { error } = await supabase.from('counselors').upsert(
    {
      id: c.id,
      municipality_id: c.municipalityId,
      name: c.name,
      title: c.title,
      department: c.department,
      accreditation_number: c.accreditationNumber,
      accreditation_level: c.accreditationLevel,
      contact: c.contact,
      email: c.email,
      status: c.status,
    },
    { onConflict: 'id' }
  );
  return error ? { error: error.message } : {};
}

export async function deleteCounselorRemote(id: string): Promise<{ error?: string }> {
  const { error } = await supabase.from('counselors').delete().eq('id', id);
  return error ? { error: error.message } : {};
}

export async function upsertCoupleRemote(cp: CoupleRecord): Promise<{ error?: string }> {
  const { error } = await supabase.from('couples').upsert(
    {
      id: cp.id,
      registration_no: cp.registrationNo,
      municipality_id: cp.municipalityId,
      groom: { fullName: cp.groomLabel, age: cp.groomAge ?? null },
      bride: { fullName: cp.brideLabel, age: cp.brideAge ?? null },
      registration_date: cp.createdAt,
      scheduled_session_id: cp.scheduledSessionId || null,
      target_wedding_date: cp.targetWeddingDate || null,
      status: cp.status,
      questionnaire_responses: cp.intake,
      certificate: cp.certificate || null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
  return error ? { error: error.message } : {};
}

/**
 * Safely merges only ONE partner's phone submission onto the latest database row
 * so simultaneous phone submissions from Bride and Groom never overwrite each other!
 */
export async function submitPartnerAnswersRemote(params: {
  coupleId: string;
  party: 'groom' | 'bride';
  partnerName: string;
  partnerAge?: number;
  answers: Record<string, any>;
  fields: FormQuestionField[];
  evaluateConflicts: (
    fields: FormQuestionField[],
    intake: CoupleRecord['intake']
  ) => { unresolvedCount: number };
}): Promise<{ couple?: CoupleRecord; error?: string }> {
  const { coupleId, party, partnerName, partnerAge, answers, fields, evaluateConflicts } = params;

  const { data: latestRow, error: fetchErr } = await supabase
    .from('couples')
    .select('*')
    .eq('id', coupleId)
    .single();

  if (fetchErr || !latestRow) {
    return { error: fetchErr?.message || 'Couple record not found.' };
  }

  const latestCouple = mapCoupleFromRow(latestRow);
  const nowIso = new Date().toISOString();

  const nextGroomAnswers =
    party === 'groom'
      ? { ...latestCouple.intake.groomAnswers, ...answers }
      : latestCouple.intake.groomAnswers;
  const nextBrideAnswers =
    party === 'bride'
      ? { ...latestCouple.intake.brideAnswers, ...answers }
      : latestCouple.intake.brideAnswers;

  const nextResolutions = { ...(latestCouple.intake.resolutions || {}) };
  for (const key of Object.keys(answers)) {
    if (nextResolutions[key] && !doAnswersMatch(nextGroomAnswers[key], nextBrideAnswers[key])) {
      delete nextResolutions[key];
    }
  }

  const mergedIntake = {
    ...latestCouple.intake,
    groomName: party === 'groom' ? partnerName || latestCouple.intake.groomName : latestCouple.intake.groomName,
    brideName: party === 'bride' ? partnerName || latestCouple.intake.brideName : latestCouple.intake.brideName,
    groomSubmittedAt: party === 'groom' ? nowIso : latestCouple.intake.groomSubmittedAt,
    brideSubmittedAt: party === 'bride' ? nowIso : latestCouple.intake.brideSubmittedAt,
    groomAnswers: nextGroomAnswers,
    brideAnswers: nextBrideAnswers,
    resolutions: nextResolutions,
  };

  const { unresolvedCount } = evaluateConflicts(fields, mergedIntake);
  const bothSubmitted = Boolean(mergedIntake.groomSubmittedAt && mergedIntake.brideSubmittedAt);

  let nextStatus = latestCouple.status;
  if (nextStatus === 'Pending Partner Input' || nextStatus === 'Conflict Detected' || nextStatus === 'Verified & Ready') {
    if (unresolvedCount > 0) {
      nextStatus = 'Conflict Detected';
    } else if (bothSubmitted) {
      nextStatus = 'Verified & Ready';
    } else {
      nextStatus = 'Pending Partner Input';
    }
  }

  const updatedCouple: CoupleRecord = {
    ...latestCouple,
    groomLabel: party === 'groom' && partnerName ? partnerName : latestCouple.groomLabel,
    brideLabel: party === 'bride' && partnerName ? partnerName : latestCouple.brideLabel,
    groomAge: party === 'groom' && partnerAge !== undefined ? partnerAge : latestCouple.groomAge,
    brideAge: party === 'bride' && partnerAge !== undefined ? partnerAge : latestCouple.brideAge,
    status: nextStatus,
    intake: mergedIntake,
    updatedAt: nowIso,
  };

  const { error: saveErr } = await upsertCoupleRemote(updatedCouple);
  if (saveErr) return { error: saveErr };
  return { couple: updatedCouple };
}

/**
 * Verifies a partner's 4-digit In-Office Part 2 PIN against Supabase without exposing the partner's PIN or answers.
 */
export async function verifyPart2PinRemote(params: {
  coupleId: string;
  party: 'groom' | 'bride';
  pin: string;
}): Promise<{ valid: boolean; error?: string }> {
  const { coupleId, party, pin } = params;
  const cleanPin = pin.trim();
  if (!cleanPin) return { valid: false, error: 'Enter your 4-digit office PIN.' };

  const { data: row, error } = await supabase
    .from('couples')
    .select('*')
    .eq('id', coupleId)
    .single();

  if (error || !row) {
    return { valid: false, error: error?.message || 'Couple record not found.' };
  }

  const couple = mapCoupleFromRow(row);
  if (!couple.intake.part2Unlocked) {
    return { valid: false, error: 'Part 2 is not unlocked yet. Please check in at the municipal PMOC desk.' };
  }

  const alreadySubmitted =
    party === 'groom'
      ? Boolean(couple.intake.part2GroomSubmittedAt)
      : Boolean(couple.intake.part2BrideSubmittedAt);
  if (alreadySubmitted) {
    return { valid: false, error: 'Your Part 2 responses are already sealed and cannot be reopened.' };
  }

  const expectedPin =
    party === 'groom' ? couple.intake.part2GroomPin : couple.intake.part2BridePin;

  if (!expectedPin || expectedPin !== cleanPin) {
    return { valid: false, error: 'Incorrect PIN. Please check your personal PIN with the municipal encoder.' };
  }

  return { valid: true };
}

/**
 * Submits Part 2 In-Office Supervised Assessment for one partner, immediately sealing it and invalidating their PIN.
 */
export async function submitPart2AnswersRemote(params: {
  coupleId: string;
  party: 'groom' | 'bride';
  pin?: string;
  answers: Record<string, any>;
  via: 'phone' | 'kiosk' | 'paper_staff';
  bypassPinForStaff?: boolean;
}): Promise<{ couple?: CoupleRecord; error?: string }> {
  const { coupleId, party, pin, answers, via, bypassPinForStaff } = params;

  const { data: latestRow, error: fetchErr } = await supabase
    .from('couples')
    .select('*')
    .eq('id', coupleId)
    .single();

  if (fetchErr || !latestRow) {
    return { error: fetchErr?.message || 'Couple record not found.' };
  }

  const latestCouple = mapCoupleFromRow(latestRow);

  if (!bypassPinForStaff) {
    if (!latestCouple.intake.part2Unlocked) {
      return { error: 'Part 2 has not been unlocked by the office yet.' };
    }
    const alreadySubmitted =
      party === 'groom'
        ? Boolean(latestCouple.intake.part2GroomSubmittedAt)
        : Boolean(latestCouple.intake.part2BrideSubmittedAt);
    if (alreadySubmitted) {
      return { error: 'Part 2 has already been sealed for this partner.' };
    }
    const expectedPin =
      party === 'groom'
        ? latestCouple.intake.part2GroomPin
        : latestCouple.intake.part2BridePin;
    if (!expectedPin || expectedPin !== (pin || '').trim()) {
      return { error: 'Invalid or expired office PIN.' };
    }
  }

  const nowIso = new Date().toISOString();
  const nextIntake = {
    ...latestCouple.intake,
    part2GroomSubmittedAt:
      party === 'groom' ? nowIso : latestCouple.intake.part2GroomSubmittedAt,
    part2BrideSubmittedAt:
      party === 'bride' ? nowIso : latestCouple.intake.part2BrideSubmittedAt,
    part2GroomVia: party === 'groom' ? via : latestCouple.intake.part2GroomVia,
    part2BrideVia: party === 'bride' ? via : latestCouple.intake.part2BrideVia,
    part2GroomAnswers:
      party === 'groom'
        ? { ...(latestCouple.intake.part2GroomAnswers || {}), ...answers }
        : latestCouple.intake.part2GroomAnswers || {},
    part2BrideAnswers:
      party === 'bride'
        ? { ...(latestCouple.intake.part2BrideAnswers || {}), ...answers }
        : latestCouple.intake.part2BrideAnswers || {},
    // Consume PIN once submitted unless entered by staff override
    part2GroomPin:
      party === 'groom' && !bypassPinForStaff ? undefined : latestCouple.intake.part2GroomPin,
    part2BridePin:
      party === 'bride' && !bypassPinForStaff ? undefined : latestCouple.intake.part2BridePin,
  };

  const updatedCouple: CoupleRecord = {
    ...latestCouple,
    intake: nextIntake,
    updatedAt: nowIso,
  };

  const { error: saveErr } = await upsertCoupleRemote(updatedCouple);
  if (saveErr) return { error: saveErr };
  return { couple: updatedCouple };
}

export async function deleteCoupleRemote(id: string): Promise<{ error?: string }> {
  const { error } = await supabase.from('couples').delete().eq('id', id);
  return error ? { error: error.message } : {};
}

export async function upsertSessionRemote(s: PMOCSession): Promise<{ error?: string }> {
  const { error } = await supabase.from('sessions').upsert(
    {
      id: s.id,
      session_code: s.sessionCode,
      municipality_id: s.municipalityId,
      date: s.date,
      start_time: s.startTime,
      end_time: s.endTime,
      venue: s.venue,
      track: s.track,
      lead_counselor_id: s.leadCounselorId,
      co_counselor_ids: s.coCounselorIds,
      max_capacity: s.maxCapacity,
      enrolled_couple_ids: s.enrolledCoupleIds,
      status: s.status,
      notes: s.notes || null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
  return error ? { error: error.message } : {};
}

export async function deleteSessionRemote(id: string): Promise<{ error?: string }> {
  const { error } = await supabase.from('sessions').delete().eq('id', id);
  return error ? { error: error.message } : {};
}

export async function upsertFormTemplateRemote(form: FormTemplate): Promise<{ error?: string }> {
  const { error } = await supabase.from('questionnaire_configs').upsert(
    {
      id: form.id,
      categories: form,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
  return error ? { error: error.message } : {};
}

export async function upsertAppBrandingRemote(params: {
  superAdminIconUrl?: string;
}): Promise<{ error?: string }> {
  const { error } = await supabase.from('questionnaire_configs').upsert(
    {
      id: 'app_branding',
      categories: {
        isAppBranding: true,
        superAdminIconUrl: params.superAdminIconUrl || null,
      },
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
  return error ? { error: error.message } : {};
}
