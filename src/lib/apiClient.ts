import type {
  CoupleRecord,
  FormQuestionField,
  FormTemplate,
  LoginScopeOption,
  Municipality,
  PMOCSession,
  PublicBirthdayHighlight,
  PublicDashboardConfig,
  PublicDashboardPayload,
  SandboxConfig,
  User,
} from '../types';
import type { CertificateVerificationResult } from '../utils/certificateVerification';
import type { SupabaseHealthResult } from './supabase';

export type ApiSecurityMode = 'unknown' | 'secured' | 'legacy_fallback';

let currentApiMode: ApiSecurityMode = 'unknown';

export function getApiSecurityMode(): ApiSecurityMode {
  return currentApiMode;
}

export class ApiNotConfiguredError extends Error {
  readonly code = 'API_NOT_CONFIGURED';
  constructor(message = 'Server API is not configured yet.') {
    super(message);
    this.name = 'ApiNotConfiguredError';
  }
}

export class UnauthorizedApiError extends Error {
  readonly code = 'UNAUTHORIZED';
  constructor(message = 'Session expired. Please sign in again.') {
    super(message);
    this.name = 'UnauthorizedApiError';
  }
}

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: 'include',
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers || {}),
    },
  });

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    // Non-JSON response (e.g., Vite HTML fallback when API route is unavailable)
    currentApiMode = 'legacy_fallback';
    throw new ApiNotConfiguredError('API route returned non-JSON response.');
  }

  const data = await res.json();

  if (res.status === 503 && data?.code === 'API_NOT_CONFIGURED') {
    currentApiMode = 'legacy_fallback';
    throw new ApiNotConfiguredError(data?.error);
  }

  currentApiMode = 'secured';

  if (res.status === 401 && data?.code === 'UNAUTHORIZED') {
    throw new UnauthorizedApiError(data?.error);
  }

  return data as T;
}

export interface PublicBootstrapPayload {
  success: boolean;
  data?: {
    municipalities: Municipality[];
    hasSuperAdmin: boolean;
    staffScopeMarkers: User[];
    sandboxConfig: SandboxConfig;
    superAdminIconUrl?: string;
    publicDashboardConfig?: PublicDashboardConfig;
    todayBirthdays?: PublicBirthdayHighlight[];
    almanac?: any;
    almanacSyncedAt?: string;
  };
  error?: string;
}

export async function fetchPublicBootstrapApi(): Promise<PublicBootstrapPayload> {
  return apiRequest<PublicBootstrapPayload>('/api/public/bootstrap');
}

export async function fetchPublicDashboardApi(params?: {
  year?: string;
  month?: string;
  district?: string;
  municipalityId?: string;
}): Promise<{ success: boolean; data?: PublicDashboardPayload; error?: string }> {
  const qs = new URLSearchParams();
  if (params?.year) qs.set('year', params.year);
  if (params?.month) qs.set('month', params.month);
  if (params?.district) qs.set('district', params.district);
  if (params?.municipalityId) qs.set('municipalityId', params.municipalityId);
  const query = qs.toString();
  return apiRequest(`/api/public/dashboard${query ? `?${query}` : ''}`);
}

export async function fetchSessionApi(): Promise<{
  authenticated: boolean;
  user?: User;
  reason?: string;
  expiresAt?: number;
  idleTimeoutMs?: number;
}> {
  return apiRequest('/api/auth/session');
}

export async function logoutApi(): Promise<{ success: boolean }> {
  return apiRequest('/api/auth/session', { method: 'POST' });
}

export async function loginIdentifierApi(
  identifier: string,
  password: string,
  selectedScope?: {
    scopeType: LoginScopeOption['scopeType'];
    scopeId: string;
  }
): Promise<{
  success: boolean;
  user?: User;
  requiresScopeSelection?: boolean;
  availableScopes?: LoginScopeOption[];
  staffName?: string;
  error?: string;
}> {
  return apiRequest('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      mode: 'identifier',
      identifier,
      password,
      ...(selectedScope
        ? {
            selectedScopeType: selectedScope.scopeType,
            selectedScopeId: selectedScope.scopeId,
          }
        : {}),
    }),
  });
}

export async function loginScopeApi(params: {
  scopeType: 'super_admin' | 'province' | 'district' | 'municipality' | 'any_staff';
  scopeId: string;
  password: string;
}): Promise<{ success: boolean; user?: User; error?: string }> {
  return apiRequest('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ mode: 'scope', ...params }),
  });
}

export async function registerSuperAdminApi(input: {
  name: string;
  email: string;
  designation: string;
  password: string;
}): Promise<{ success: boolean; user?: User; error?: string }> {
  return apiRequest('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ mode: 'register_super_admin', ...input }),
  });
}

export async function verifyCurrentPasswordApi(
  password: string
): Promise<{ success: boolean; error?: string }> {
  return apiRequest('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ mode: 'verify_password', password }),
  });
}

export async function fetchStaffStateApi(): Promise<{
  success: boolean;
  currentUser?: User;
  data?: any;
  error?: string;
}> {
  return apiRequest('/api/staff/state');
}

export async function staffMutateApi<T = { error?: string }>(
  action: string,
  payload?: any
): Promise<T> {
  return apiRequest<T>('/api/staff/mutate', {
    method: 'POST',
    body: JSON.stringify({ action, payload }),
  });
}

export async function checkSupabaseHealthApi(): Promise<SupabaseHealthResult> {
  return staffMutateApi<SupabaseHealthResult>('healthCheck');
}

export async function fetchPublicIntakeBundleApi(registrationNo: string): Promise<{
  couple: CoupleRecord | null;
  municipality: Municipality | null;
  form: FormTemplate | null;
  session: PMOCSession | null;
  leadCounselorName?: string;
  coCounselorNames?: string[];
  error?: string;
}> {
  const q = encodeURIComponent(registrationNo.trim().toUpperCase());
  return apiRequest(`/api/public/intake?code=${q}`);
}

export async function fetchPublicMunicipalityApi(municipalityId: string): Promise<{
  municipality: Municipality | null;
  error?: string;
}> {
  const q = encodeURIComponent(municipalityId);
  return apiRequest(`/api/public/intake?municipalityId=${q}`);
}

export async function fetchPublicMunicipalitiesApi(): Promise<{
  municipalities: Municipality[];
  error?: string;
}> {
  return apiRequest('/api/public/intake?listMunicipalities=1');
}

export async function publicIntakePostApi<T = any>(
  action: string,
  payload: Record<string, any>
): Promise<T> {
  return apiRequest<T>('/api/public/intake', {
    method: 'POST',
    body: JSON.stringify({ action, ...payload }),
  });
}

export async function verifyCertificatePublicApi(
  query: string,
  hash?: string | null
): Promise<CertificateVerificationResult> {
  const params = new URLSearchParams();
  params.set('query', query.trim().toUpperCase());
  if (hash && hash.trim()) {
    params.set('hash', hash.trim().toUpperCase());
  }
  return apiRequest<CertificateVerificationResult>(`/api/public/verify?${params.toString()}`);
}

export interface SupabaseTableStorageMetric {
  name: string;
  rowCount: number;
  totalBytes: number;
  tableBytes: number;
  indexBytes: number;
  toastBytes: number;
}

export interface SupabaseBucketStorageMetric {
  id: string;
  name: string;
  isPublic: boolean;
  fileCount: number;
  totalBytes: number;
}

export interface SupabaseStorageReport {
  projectRef: string;
  measuredAt: string;
  dbLatencyMs: number;
  telemetryMode: 'exact_postgres' | 'estimated_payload' | 'client_estimate';
  rpcErrorNote: string | null;
  databaseBytes: number;
  publicSchemaBytes: number;
  systemOverheadBytes: number;
  fileStorageBytes: number;
  fileStorageCount: number;
  totalRecords: number;
  avgCoupleBytes: number;
  tables: SupabaseTableStorageMetric[];
  storageBuckets: SupabaseBucketStorageMetric[];
  breakdown: {
    liveCouplesCount: number;
    sandboxCouplesCount: number;
    liveCouplesBytes: number;
    sandboxCouplesBytes: number;
    liveSessionsCount: number;
    sandboxSessionsCount: number;
    sandboxSessionsBytes: number;
    printedSnapshotsBytes: number;
    inlineLogosBytes: number;
    counselorAvatarsBytes: number;
  };
}

export async function fetchSupabaseStorageApi(): Promise<{
  success: boolean;
  data?: SupabaseStorageReport;
  error?: string;
}> {
  return apiRequest('/api/staff/storage');
}

export type { FormQuestionField };
