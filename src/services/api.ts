import { Platform } from 'react-native';
import Constants from 'expo-constants';

// ---------------------------------------------------------------------------
// Dynamic API Base URL Resolution & Runtime Server Discovery
// ---------------------------------------------------------------------------
// Allows the mobile app to connect seamlessly whether running on:
//   • Physical phone via Wi-Fi → default to verified LAN IP (192.168.1.5:8000)
//   • Android Emulator          → routes 10.0.2.2:8000
//   • iOS Simulator / Web       → routes localhost:8000
//   • Custom IP entered by user at runtime via the Login diagnostic UI
// ---------------------------------------------------------------------------

export const KNOWN_PC_LAN_IP = '192.168.1.15';
export const PROD_API_URL = 'https://api.crm.thesspartners.com/api/v1';
export const API_PORT = 8000;

let userConfiguredHost: string | null = null;

export function setUserConfiguredHost(host: string | null) {
  userConfiguredHost = host ? host.trim() : null;
}

export function getUserConfiguredHost(): string | null {
  return userConfiguredHost;
}

export function validateMobileNumber(phone: string, label = 'Mobile number'): { valid: boolean; error?: string } {
  if (!phone || !phone.trim()) {
    return { valid: false, error: `${label} is compulsory and cannot be left blank.` };
  }
  const clean = phone.trim();
  const digits = clean.replace(/\D/g, '');
  let standardDigits = digits;
  if (digits.length === 12 && digits.startsWith('91')) {
    standardDigits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    standardDigits = digits.slice(1);
  }

  if (standardDigits.length < 10) {
    return { valid: false, error: `${label} must contain at least 10 digits (got '${clean}').` };
  }
  if (standardDigits.length > 15) {
    return { valid: false, error: `${label} cannot exceed 15 digits.` };
  }
  if (new Set(standardDigits).size <= 2) {
    return { valid: false, error: `${label} '${clean}' is not a valid real mobile number.` };
  }
  if (['1234567890', '0123456789', '9876543210', '0987654321'].includes(standardDigits)) {
    return { valid: false, error: `${label} cannot be a generic placeholder.` };
  }
  if (standardDigits.length === 10 && !/^[6-9]/.test(standardDigits)) {
    return { valid: false, error: `${label} must start with 6, 7, 8, or 9 for a valid 10-digit mobile number.` };
  }
  return { valid: true };
}

export function resolveApiBaseUrl(): string {
  // 0. In release / standalone APK build, always prefer HTTPS production URL (never bake a local LAN IP)
  if (typeof __DEV__ !== 'undefined' && !__DEV__) {
    const envUrl = (process.env.EXPO_PUBLIC_API_URL || '').replace(/\/+$/, '');
    if (envUrl.startsWith('https://')) {
      return envUrl.endsWith('/api/v1') ? envUrl : `${envUrl}/api/v1`;
    }
    return PROD_API_URL;
  }

  // 1. Development environment variable (Expo standard)
  if (process.env.EXPO_PUBLIC_API_URL) {
    const envUrl = process.env.EXPO_PUBLIC_API_URL.replace(/\/+$/, '');
    return envUrl.endsWith('/api/v1') ? envUrl : `${envUrl}/api/v1`;
  }

  // 2. User manual override (if configured in app)
  if (userConfiguredHost) {
    let clean = userConfiguredHost.replace(/\/+$/, '');
    if (!clean.startsWith('http://') && !clean.startsWith('https://')) {
      clean = `http://${clean}`;
    }
    if (!clean.includes(':8000') && !clean.includes(':80') && !clean.includes(':443')) {
      clean = `${clean}:${API_PORT}`;
    }
    return clean.endsWith('/api/v1') ? clean : `${clean}/api/v1`;
  }

  // 2. Try Expo host detection from multiple possible properties in Expo SDKs
  const c = Constants as any;
  const rawExpoHost =
    Constants.expoConfig?.hostUri ||
    c?.manifest?.debuggerHost ||
    c?.manifest2?.extra?.expoClient?.hostUri ||
    c?.manifest?.hostUri ||
    c?.experienceUrl;

  if (rawExpoHost && typeof rawExpoHost === 'string') {
    const withoutProto = rawExpoHost.replace(/^[a-zA-Z]+:\/\//, '');
    const lanIp = withoutProto.split(':')[0].split('/')[0];
    if (lanIp && lanIp !== 'localhost' && lanIp !== '127.0.0.1' && !lanIp.startsWith('10.0.2.')) {
      return `http://${lanIp}:${API_PORT}/api/v1`;
    }
  }

  // 3. Fallback for physical devices vs emulators:
  // On physical Android/iOS phones, 10.0.2.2 and localhost never connect to the PC!
  const isPhysicalPhone = Constants.isDevice ?? true;
  if (isPhysicalPhone) {
    return `http://${KNOWN_PC_LAN_IP}:${API_PORT}/api/v1`;
  }

  // 4. Android emulator fallback (10.0.2.2 routes to PC localhost)
  if (Platform.OS === 'android') {
    return `http://10.0.2.2:${API_PORT}/api/v1`;
  }

  // 5. iOS Simulator & Web fallback
  return `http://localhost:${API_PORT}/api/v1`;
}

/** Returns the active API base URL */
export function getApiBaseUrl(): string {
  return resolveApiBaseUrl();
}

// ---------------------------------------------------------------------------
// Network timeout (8 seconds) — prevents infinite spinner on unreachable host
// ---------------------------------------------------------------------------
const REQUEST_TIMEOUT_MS = 8000;

let authToken: string | null = null;
let sessionExpiredHandler: (() => void) | null = null;
let lastSessionExpiredAt = 0;

export function setSessionExpiredHandler(handler: (() => void) | null) {
  sessionExpiredHandler = handler;
}

type MutationListener = (info: { method: string; endpoint: string }) => void;
const mutationListeners = new Set<MutationListener>();

export function onDataMutated(listener: MutationListener): () => void {
  mutationListeners.add(listener);
  return () => {
    mutationListeners.delete(listener);
  };
}

export function emitDataMutated(method: string, endpoint: string) {
  mutationListeners.forEach((fn) => {
    try {
      fn({ method, endpoint });
    } catch {
      // ignore listener errors
    }
  });
}

export function setMobileAuthToken(token: string | null) {
  authToken = token;
}

export function getMobileAuthToken(): string | null {
  return authToken;
}

/** Fast diagnostic probe for backend & database health */
export async function pingServer(): Promise<{
  ok: boolean;
  status?: number;
  url: string;
  error?: string;
  database?: string;
  latencyMs?: number;
}> {
  const baseUrl = getApiBaseUrl();
  const testUrl = `${baseUrl}/health`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4000);
  const startTime = Date.now();

  try {
    const res = await fetch(testUrl, {
      method: 'GET',
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    const latencyMs = Date.now() - startTime;
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      return { ok: true, status: res.status, url: testUrl, database: data.database, latencyMs };
    }
    return { ok: false, status: res.status, url: testUrl, error: res.status >= 500 ? 'Server error' : 'Unable to connect', latencyMs };
  } catch (err: any) {
    clearTimeout(timeoutId);
    const latencyMs = Date.now() - startTime;
    const msg =
      err.name === 'AbortError'
        ? 'Connection timed out (4s). Server not responding.'
        : err.message || 'Cannot reach server';
    return { ok: false, url: testUrl, error: msg, latencyMs };
  }
}

function toFriendlyErrorMessage(raw: string, statusCode?: number, endpoint?: string): string {
  const s = String(raw || '').trim();
  const lower = s.toLowerCase();
  const isLoginEndpoint = Boolean(endpoint && endpoint.startsWith('/auth/login'));

  if (lower.includes('econnrefused') || lower.includes('enotfound') || lower.includes('server unreachable')) {
    return 'Unable to connect to the server. Please try again shortly.';
  }
  if (lower.includes('timed out') || lower.includes('timeout') || lower === 'aborterror' || lower.includes('request aborted')) {
    return 'The server is taking too long to respond. Please check your internet and try again.';
  }
  if (
    lower.includes('network request failed') ||
    lower.includes('failed to fetch') ||
    lower.includes('offline')
  ) {
    return 'No internet connection. Please check your Wi-Fi or mobile data and try again.';
  }
  if (isLoginEndpoint && (statusCode === 401 || lower.includes('incorrect') || lower.includes('invalid') || lower.includes('credentials') || lower.includes('password'))) {
    return 'Incorrect email or password. Please try again.';
  }
  if (statusCode === 401 || lower.includes('invalid token') || lower.includes('token expired') || lower.includes('unauthorized') || lower.includes('session expired')) {
    return 'Your session has expired. Please log in again.';
  }
  if (statusCode === 403 || lower.includes('forbidden') || lower.includes('permission')) {
    return s && !lower.includes('forbidden') && !lower.includes('http 403')
      ? s
      : "You don't have permission to perform this action.";
  }
  if (statusCode === 404 || lower.includes('not found') || lower.includes('object does not exist')) {
    return s && !lower.includes('404') && !lower.includes('object does not exist')
      ? s
      : 'This item could not be found. It may have been deleted.';
  }
  if (
    (statusCode && statusCode >= 500) ||
    lower.includes('integrityerror') ||
    lower.includes('internal server error') ||
    lower.includes('request failed with status code') ||
    lower.includes('traceback') ||
    lower.includes('pymongo') ||
    lower.includes('keyerror') ||
    lower.includes('valueerror') ||
    lower.includes('objectid')
  ) {
    return 'Something went wrong on our server. Please try again in a moment.';
  }
  if (lower.includes('not authenticated') || lower.includes('could not validate credentials')) {
    return 'Your session has expired. Please log in again.';
  }
  if (lower.includes('json') || lower.includes('syntaxerror') || lower.includes('unexpected token')) {
    return 'Could not load data right now. Please try again.';
  }
  if (!s) return 'Please check your details and try again.';
  return s;
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const baseUrl = getApiBaseUrl();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }

  // 8-second AbortController timeout
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${endpoint}`, {
      ...options,
      headers,
      signal: controller.signal,
    });
  } catch (err: any) {
    clearTimeout(timeoutId);
    if (err?.name === 'AbortError') {
      throw new Error('The server is taking too long to respond. Please check your internet and try again.');
    }
    throw new Error('No internet connection. Please check your Wi-Fi or mobile data and try again.');
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    const errorBody = await response.json().catch(() => null);
    const rawDetail = errorBody?.detail;
    let msg = 'Please check your details and try again.';
    if (response.status >= 500) {
      msg = 'Something went wrong on our server. Please try again in a moment.';
    } else if (response.status === 401) {
      if (endpoint.startsWith('/auth/login')) {
        msg =
          typeof rawDetail === 'string' && rawDetail.trim() && !rawDetail.toLowerCase().includes('token')
            ? toFriendlyErrorMessage(rawDetail.trim(), 401, endpoint)
            : 'Incorrect email or password. Please try again.';
      } else {
        msg = 'Your session has expired. Please log in again.';
        if (authToken && sessionExpiredHandler && Date.now() - lastSessionExpiredAt > 3000) {
          lastSessionExpiredAt = Date.now();
          authToken = null;
          setTimeout(() => sessionExpiredHandler?.(), 0);
        }
      }
    } else if (typeof rawDetail === 'string' && rawDetail.trim()) {
      msg = toFriendlyErrorMessage(rawDetail.trim(), response.status, endpoint);
    } else if (Array.isArray(rawDetail) && rawDetail.length > 0) {
      const fieldMap: Record<string, string> = {
        first_party_phone: '1st Party Mobile',
        second_party_phone: '2nd Party Mobile',
        customer_phone: 'Client Mobile Number',
        primary_phone: 'Primary Mobile Number',
        whatsapp_phone: 'WhatsApp Number',
        customer_name: 'Client Name',
        full_name: 'Full Name',
        email: 'Email Address',
        password: 'Password',
        looking_for: 'Property Configuration (BHK)',
        budget_min: 'Minimum Budget',
        budget_max: 'Maximum Budget',
        society_name: 'Society Name',
        expected_amount: 'Expected Price / Rent',
        security_deposit: 'Security Deposit',
        maintenance_charges: 'Maintenance Charges',
        location: 'Location',
        preferred_locations: 'Preferred Locations',
        floor: 'Floor',
        area_sqft: 'Area (sq. ft.)',
        owner_name: 'Owner Name',
        owner_phone: 'Owner Mobile Number',
        agent_phone: 'Agent Mobile Number',
        property_id: 'Property',
        enquiry_id: 'Enquiry',
        visit_id: 'Visit',
        meeting_id: 'Meeting',
        task_id: 'Task',
        title: 'Title',
        description: 'Description',
        deal_amount: 'Deal Amount',
        token_amount: 'Token Amount',
        final_price: 'Final Price',
        tenure_months: 'Tenure (Months)',
        lock_in_months: 'Lock-in (Months)',
        agreement_start_date: 'Agreement Start Date',
        external_property_address: 'Property Address',
        external_source_name: 'Source Name',
        external_source_phone: 'Source Mobile Number',
        scheduled_at: 'Date & Time',
        new_scheduled_at: 'New Date & Time',
        new_password: 'New Password',
        current_password: 'Current Password',
        reason: 'Reason',
        remarks: 'Notes',
        notes: 'Notes',
      };
      msg = rawDetail
        .map((e: any) => {
          const rawKey = String((e?.loc || []).slice(-1)[0] || '');
          const label = fieldMap[rawKey] || (rawKey && rawKey !== 'body' ? rawKey.replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase()) : 'This field');
          const rawMsg = String(e?.msg || '').replace(/^Value error,\s*/i, '').trim();
          const low = rawMsg.toLowerCase();
          if (low === 'field required') return `Please enter ${label}.`;
          if (low.includes('at least 1 character')) return `Please select or enter ${label}.`;
          const minMatch = low.match(/at least (\d+) character/);
          if (minMatch) return `${label} must be at least ${minMatch[1]} characters.`;
          const maxMatch = low.match(/at most (\d+) character/);
          if (maxMatch) return `${label} must be ${maxMatch[1]} characters or less.`;
          if (low.includes('greater than 0')) return `${label} must be greater than 0.`;
          if (low.includes('greater than or equal to 0')) return `${label} cannot be negative.`;
          if (low.includes('valid email')) return `Please enter a valid email address.`;
          if (low.includes('valid number') || low.includes('valid integer') || low.includes('valid float')) return `Please enter a valid number for ${label}.`;
          if (low.includes('valid datetime') || low.includes('valid date')) return `Please choose a valid ${label}.`;
          if (low.includes('valid string')) return `Please enter valid text for ${label}.`;
          if (low.includes('valid list')) return `Please select at least one option for ${label}.`;
          return rawMsg ? `${label}: ${rawMsg}` : `Please check ${label}.`;
        })
        .join(' ');
    } else if (rawDetail && typeof rawDetail === 'object' && rawDetail.message) {
      msg = toFriendlyErrorMessage(String(rawDetail.message), response.status);
    } else if (response.status === 403) {
      msg = 'You do not have permission for this action.';
    } else if (response.status === 404) {
      msg = 'We could not find this item. It may have been removed.';
    } else if (response.status === 409) {
      msg = 'This conflicts with an existing record. Please refresh and try again.';
    }
    throw new Error(msg);
  }

  const result = await response.json();
  const method = String(options.method || 'GET').toUpperCase();
  if (method !== 'GET' && !endpoint.startsWith('/auth/login')) {
    emitDataMutated(method, endpoint);
  }
  return result;
}

export interface AdditionalCharge {
  name: string;
  amount: number;
  frequency: 'one_time' | 'monthly';
}

export interface MobileUser {
  id: string;
  full_name: string;
  email: string;
  mobile?: string;
  role: 'super_admin' | 'admin' | 'executive' | 'field_executive';
  account_status: 'active' | 'invited' | 'deactivated';
  must_change_password?: boolean;
  created_at?: string;
  last_login_at?: string;
}

export interface MobileProperty {
  id: string;
  property_id: string;
  transaction_type: 'rent' | 'sale';
  property_type: string;
  property_types?: string[];
  bhk?: string;
  floor?: string;
  tower?: string;
  furnishing_options?: string[];
  additional_rooms: string[];
  society_id: string;
  society_name: string;
  location: string;
  expected_amount: number;
  currency: string;
  negotiable: boolean;
  security_deposit?: number;
  maintenance_mode: 'included' | 'extra';
  maintenance_amount?: number;
  additional_charges: AdditionalCharge[];
  owner_name: string;
  owner_phone: string;
  agent_name?: string;
  agent_phone?: string;
  tenant_type?: string;
  status: 'available' | 'rented' | 'sold' | 'reserved' | 'under_negotiation' | 'archived' | 'unavailable' | 'on_hold';
  is_external?: boolean;
  unavailable_reason?: string;
  notes?: string;
  created_by?: string;
  created_by_name?: string;
  created_by_role?: string;
  creator_name?: string;
  assigned_to_name?: string;
  created_at: string;
}

export interface MobileSociety {
  id: string;
  society_id: string;
  name: string;
  society_name?: string;
  location?: string;
  is_active: boolean;
}

export interface MobileMasterOption {
  id: string;
  category: string;
  value: string;
  is_active: boolean;
}

export interface MobileCustomer {
  id: string;
  customer_id: string;
  name: string;
  primary_phone: string;
  primary_phone_normalized: string;
  alternate_phone?: string;
  whatsapp_phone?: string;
  customer_type: string;
  lead_source?: string;
  priority: string;
  enquiries_count: number;
  notes?: string;
  created_at?: string;
}

export interface MobileEnquiry {
  id: string;
  enquiry_id: string;
  customer_id: string;
  customer_name: string;
  customer_phone: string;
  transaction_type: 'rent' | 'sale';
  looking_for: string;
  configurations?: string[];
  furnishing_preferences?: string[];
  preferred_locations: string[];
  preferred_societies: string[];
  budget_min: number;
  budget_max: number;
  status: string;
  priority: string;
  tenant_type?: string;
  notes?: string;
  created_by?: string;
  created_by_name?: string;
  created_by_role?: string;
  creator_name?: string;
  assigned_to_name?: string;
  created_at: string;
}

export interface AutocompleteSuggestion {
  id: string;
  entity_type: 'property' | 'enquiry' | 'customer';
  title: string;
  subtitle: string;
  badge: string;
  extra?: Record<string, any>;
}

export interface MobileSearchResultItem {
  type: 'property' | 'customer' | 'enquiry';
  entity_type?: 'property' | 'customer' | 'enquiry';
  id: string;
  title: string;
  subtitle: string;
  badge?: string;
  metadata?: Record<string, any>;
  data?: Record<string, any>;
}

export interface MobilePropertyMatchItem {
  property?: {
    id?: string;
    property_id: string;
    society_name: string;
    location: string;
    property_type?: string;
    bhk?: string;
    expected_amount: number;
    transaction_type?: string;
    currency?: string;
    negotiable?: boolean;
    status?: string;
    owner_name?: string;
    owner_phone?: string;
  };
  property_id?: string;
  society_name?: string;
  location?: string;
  bhk?: string;
  expected_amount?: number;
  currency?: string;
  negotiable?: boolean;
  status?: string;
  match_score: number;
  match_reasons: string[];
  owner_name?: string;
  owner_phone?: string;
}

export interface MobileEnquiryMatchesResponse {
  enquiry_id: string;
  total_matches: number;
  matches: MobilePropertyMatchItem[];
}

export interface MobileVisit {
  id: string;
  visit_id: string;
  customer_id: string;
  customer_name: string;
  customer_phone: string;
  enquiry_id: string;
  property_id: string;
  property_society: string;
  property_bhk?: string;
  property_location: string;
  property_amount: number;
  property_transaction_type: string;
  scheduled_at: string;
  assigned_to?: string;
  assigned_name?: string;
  claim_status: 'direct_assigned' | 'unclaimed' | 'claimed';
  claimed_by?: string;
  claimed_by_name?: string;
  claimed_at?: string;
  status: 'scheduled' | 'in_progress' | 'completed' | 'rescheduled' | 'cancelled';
  notes?: string;
  outcome?: string;
  remarks?: string;
  reschedule_reason?: string;
  cancellation_reason?: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface MobileFollowUp {
  id: string;
  followup_id: string;
  customer_id: string;
  customer_name: string;
  customer_phone: string;
  enquiry_id: string;
  enquiry_requirement?: string;
  scheduled_at: string;
  responsible_employee: string;
  responsible_name?: string;
  notes: string;
  status: 'scheduled' | 'due' | 'completed' | 'missed' | 'cancelled';
  outcome?: string;
  remarks?: string;
  completed_at?: string;
  reschedule_reason?: string;
  cancellation_reason?: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface MobileFollowUpsResponse {
  items: MobileFollowUp[];
  total: number;
  overdue_count: number;
  today_count: number;
  upcoming_count: number;
}

export interface MobileTask {
  id: string;
  task_id: string;
  title: string;
  task_type: string;
  assigned_to: string;
  assigned_name?: string;
  assigned_by: string;
  assigned_by_name?: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'pending' | 'acknowledged' | 'in_progress' | 'completed' | 'cancelled';
  target_client_name?: string;
  target_client_phone?: string;
  monthly_budget?: string;
  asset_preference?: string;
  property_id?: string;
  enquiry_id?: string;
  lockbox_tag?: string;
  sla_minutes: number;
  due_at?: string;
  instructions?: string;
  acknowledged_at?: string;
  completed_at?: string;
  completion_remarks?: string;
  created_at: string;
  updated_at: string;
}

export interface MobileAnnouncement {
  id: string;
  title: string;
  body: string;
  audience: string;
  priority: string;
  created_by: string;
  created_by_name?: string;
  created_at: string;
  expires_at?: string;
}

export interface MobileNotification {
  id: string;
  user_id: string;
  title: string;
  body: string;
  notification_type: string;
  entity_type?: string;
  entity_id?: string;
  is_read: boolean;
  created_at: string;
}

export const mobileApi = {
  // Authentication
  login: async (email: string, password: string, device_id = 'mobile-device') => {
    const res = await request<{ access_token: string; user: any }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, device_id, platform: 'android', device_name: 'Mobile App' }),
    });
    setMobileAuthToken(res.access_token);
    return res;
  },
  me: () => request<any>('/auth/me'),
  changePassword: (newPassword: string, currentPassword?: string) =>
    request<MobileUser>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ new_password: newPassword, current_password: currentPassword }),
    }),
  logout: () => {
    setMobileAuthToken(null);
  },
  requestAdminPasswordReset: (
    email: string,
    reason?: string,
    deviceModel?: string,
    osVersion?: string,
    appVersion?: string
  ) =>
    request<{ detail: string }>('/auth/request-admin-password-reset', {
      method: 'POST',
      body: JSON.stringify({
        email,
        reason,
        device_model: deviceModel,
        os_version: osVersion,
        app_version: appVersion,
      }),
    }),

  getProperties: (search?: string, transactionType?: string, statusFilter?: string, isExternal?: boolean, includeArchived?: boolean, limit?: number) => {
    const params = new URLSearchParams();
    if (search) params.append('search', search);
    if (transactionType && transactionType !== 'All') params.append('transaction_type', transactionType.toLowerCase());
    if (statusFilter) params.append('status', statusFilter.toLowerCase());
    if (isExternal !== undefined) params.append('is_external', String(isExternal));
    if (includeArchived) params.append('include_archived', 'true');
    if (limit) params.append('limit', String(limit));
    const qs = params.toString() ? `?${params.toString()}` : '';
    return request<{ items: MobileProperty[]; total: number }>(`/properties${qs}`);
  },
  archiveProperty: (propertyId: string, reason?: string) => {
    const qs = reason && reason.trim() ? `?reason=${encodeURIComponent(reason.trim())}` : '';
    return request<MobileProperty>(`/properties/${encodeURIComponent(propertyId)}/archive${qs}`, { method: 'POST' });
  },
  getProperty: (id: string) => request<MobileProperty>(`/properties/${id}`),
  createProperty: (data: any) => request<MobileProperty>('/properties', { method: 'POST', body: JSON.stringify(data) }),
  updateProperty: (propertyId: string, data: any) =>
    request<MobileProperty>(`/properties/${propertyId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  addPropertyNote: (
    propertyId: string,
    data: { notes: string; category?: string; scheduled_call_at?: string }
  ) =>
    request<MobileProperty>(`/properties/${encodeURIComponent(propertyId)}/notes`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  editPropertyNote: (
    propertyId: string,
    noteIndex: number,
    data: { notes: string; category?: string; scheduled_call_at?: string }
  ) =>
    request<MobileProperty>(`/properties/${encodeURIComponent(propertyId)}/notes/${noteIndex}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  // Master Data & Societies
  getSocieties: () => request<MobileSociety[]>('/societies?is_active=true'),
  createSociety: (name: string, location?: string) =>
    request<MobileSociety>('/societies', { method: 'POST', body: JSON.stringify({ name, location }) }),
  getMasterData: (category?: string) =>
    request<MobileMasterOption[]>(`/master-data?is_active=true${category ? `&category=${category}` : ''}`),
  createMasterDataOption: (category: string, value: string) =>
    request<MobileMasterOption>('/master-data', { method: 'POST', body: JSON.stringify({ category, value }) }),
  updateMasterDataOption: (id: string, data: { value?: string; sort_order?: number; is_active?: boolean }) =>
    request<MobileMasterOption>(`/master-data/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteMasterDataOption: (id: string) =>
    request<{ status: string; id: string }>(`/master-data/${id}`, { method: 'DELETE' }),
  updateSociety: (id: string, data: { name?: string; location?: string; is_active?: boolean }) =>
    request<MobileSociety>(`/societies/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteSociety: (id: string) =>
    request<{ status: string; society_id: string }>(`/societies/${id}`, { method: 'DELETE' }),

  // Users & Staff Management
  getUsers: (role?: string) => {
    const qs = role && role !== 'All' ? `?role=${role.toLowerCase()}` : '';
    return request<MobileUser[]>(`/users${qs}`);
  },
  createUser: (data: { full_name: string; email: string; mobile: string; role: string; password: string }) =>
    request<MobileUser>('/users/create', { method: 'POST', body: JSON.stringify(data) }),
  deactivateUser: (userId: string) =>
    request<{ detail: string }>(`/users/${userId}/deactivate`, { method: 'POST' }),
  reactivateUser: (userId: string) =>
    request<{ detail: string }>(`/users/${userId}/reactivate`, { method: 'POST' }),
  deleteUser: (userId: string) =>
    request<{ detail: string }>(`/users/${userId}`, { method: 'DELETE' }),
  resetUserPassword: (userId: string, newPassword: string) =>
    request<{ detail: string }>(`/users/${userId}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ new_password: newPassword }),
    }),

  // Reports KPIs
  getReportKPIs: () => request<any>('/reports/kpis'),

  // Customers
  checkDuplicatePhone: (phone: string) =>
    request<{ has_duplicate: boolean; matches: any[] }>(`/customers/check-phone?phone=${encodeURIComponent(phone)}`),
  getCustomers: (search?: string) => {
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';
    return request<{ items: MobileCustomer[]; total: number }>(`/customers${qs}`);
  },
  getCustomer360: (customerId: string) =>
    request<{
      customer: MobileCustomer;
      enquiries: MobileEnquiry[];
      visits: any[];
      followups: any[];
      matched_properties: any[];
      stats: {
        total_enquiries: number;
        active_enquiries: number;
        total_visits: number;
        pending_visits: number;
        total_followups: number;
        pending_followups: number;
        matched_properties_count: number;
      };
    }>(`/customers/${encodeURIComponent(customerId)}/360`),
  addCustomerFollowup: (
    customerId: string,
    data: { notes: string; scheduled_at?: string; enquiry_id?: string }
  ) =>
    request<any>(`/customers/${encodeURIComponent(customerId)}/followups`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  createCustomer: (data: any) => request<MobileCustomer>('/customers', { method: 'POST', body: JSON.stringify(data) }),
  updateCustomer: (customerId: string, data: Partial<MobileCustomer>) =>
    request<MobileCustomer>(`/customers/${customerId}`, { method: 'PATCH', body: JSON.stringify(data) }),

  // Enquiries
  getEnquiries: (search?: string, status?: string, activeOnly?: boolean) => {
    const params = new URLSearchParams();
    if (search) params.append('search', search);
    if (status && status !== 'All') params.append('status', status.toLowerCase().replace(' ', '_').replace('-', '_'));
    if (activeOnly) params.append('active_only', 'true');
    const qs = params.toString() ? `?${params.toString()}` : '';
    return request<{ items: MobileEnquiry[]; total: number }>(`/enquiries${qs}`);
  },
  getEnquiry: (enquiryId: string) => request<MobileEnquiry>(`/enquiries/${encodeURIComponent(enquiryId)}`),
  getEnquiryDossier: (enquiryId: string) =>
    request<{
      enquiry: MobileEnquiry & {
        alternate_phone?: string;
        whatsapp_phone?: string;
        customer_type?: string;
        lead_source?: string;
        lead_source_other?: any;
      };
      other_active_enquiries: Array<{
        enquiry_id: string;
        customer_name: string;
        looking_for: string;
        transaction_type: string;
        budget_min: number;
        budget_max: number;
        status: string;
        claimed_by_name?: string;
        can_open: boolean;
      }>;
      visits: any[];
      meetings: any[];
      followups: any[];
      matched_properties: any[];
      timeline: any[];
    }>(`/enquiries/${encodeURIComponent(enquiryId)}/dossier`),
  checkEnquiryPhone: (phone: string) =>
    request<{ has_existing: boolean; active_count: number; total_count: number; matches: any[] }>(
      `/enquiries/check-phone?phone=${encodeURIComponent(phone)}`
    ),
  getEnquiryTimeline: (enquiryId: string) =>
    request<{ enquiry_id: string; events: Array<{ id: string; type: string; event_type: string; actor_name: string; actor_role: string; title: string; description: string; timestamp: string }> }>(`/enquiries/${enquiryId}/timeline`),
  createEnquiry: (data: any) => request<MobileEnquiry>('/enquiries', { method: 'POST', body: JSON.stringify(data) }),
  changeEnquiryStatus: (id: string, newStatus: string, reason?: string) =>
    request<MobileEnquiry>(`/enquiries/${id}/status`, {
      method: 'POST',
      body: JSON.stringify({ status: newStatus, reason }),
    }),

  // Global Search & Matching
  globalSearch: async (query: string, scope?: string) => {
    const params = new URLSearchParams({ q: query });
    if (scope && scope !== 'all') {
      params.append('type', scope);
    }
    const res = await request<{ query: string; total_results: number; results: any[] }>(`/search?${params.toString()}`);
    const normalizedResults: MobileSearchResultItem[] = (res.results || []).map((item: any) => ({
      ...item,
      type: (item.type || item.entity_type) as 'property' | 'customer' | 'enquiry',
      entity_type: (item.entity_type || item.type) as 'property' | 'customer' | 'enquiry',
      id: String(item.id || item.entity_id || item._id || ''),
    }));
    return {
      ...res,
      results: normalizedResults,
    };
  },
  getSuggestions: (query: string, entity: 'all' | 'property' | 'customer' | 'enquiry' = 'all', limit: number = 8, externalOnly?: boolean) => {
    const params = new URLSearchParams({ q: query, entity, limit: String(limit) });
    if (externalOnly !== undefined) params.append('external_only', String(externalOnly));
    return request<{ query: string; total: number; suggestions: AutocompleteSuggestion[] }>(`/search/suggestions?${params.toString()}`);
  },
  getEnquiryMatches: (enquiryId: string) =>
    request<MobileEnquiryMatchesResponse>(`/search/matches/${enquiryId}`),
  getPropertyMatches: (propertyId: string) =>
    request<{
      property_id: string;
      society_name: string;
      property_type: string;
      expected_amount: number;
      total_matches: number;
      matches: Array<{
        enquiry_id: string;
        customer_name: string;
        customer_phone: string;
        looking_for: string;
        budget_min: number;
        budget_max: number;
        status: string;
        priority: string;
        tenant_type?: string;
        match_score: number;
        match_reasons: string[];
        created_at?: string;
      }>;
    }>(`/search/property-matches/${propertyId}`),

  // Visits & Schedule
  getBusySlots: (date: string, assigneeId?: string) => {
    const qs = new URLSearchParams({ date });
    if (assigneeId) qs.append('assignee_id', assigneeId);
    return request<{ busy_times: string[] }>(`/visits/busy-slots?${qs.toString()}`);
  },
  getVisits: (params: {
    status?: string;
    claim_status?: string;
    my_visits?: boolean;
    open_claims_only?: boolean;
    date?: string;
    search?: string;
    property_id?: string;
    tab?: 'today' | 'upcoming' | 'total' | 'completed' | 'history';
    month?: string;
  } = {}) => {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '') {
        searchParams.append(key, String(val));
      }
    });
    if (!searchParams.has('tz_offset')) {
      searchParams.append('tz_offset', String(-new Date().getTimezoneOffset()));
    }
    return request<{ items: MobileVisit[]; total: number; open_claims_count: number; today_visits_count: number }>(`/visits?${searchParams.toString()}`);
  },
  claimVisit: (visitId: string) => request<MobileVisit>(`/visits/${visitId}/claim`, { method: 'POST' }),
  completeVisit: (visitId: string, outcome?: string, remarks?: string) =>
    request<MobileVisit>(`/visits/${visitId}/complete`, {
      method: 'POST',
      body: JSON.stringify({ outcome, remarks }),
    }),
  rescheduleVisit: (visitId: string, newDate: string, reason: string) =>
    request<MobileVisit>(`/visits/${visitId}/reschedule`, {
      method: 'POST',
      body: JSON.stringify({ new_scheduled_at: newDate, reason }),
    }),
  createVisit: (data: {
    enquiry_id: string;
    property_id: string;
    scheduled_at: string;
    assigned_to?: string;
    visit_mode?: 'assign' | 'self' | 'open';
    external_property_label?: string;
    external_property_source?: string;
    external_property_id?: string;
    external_property_details?: string;
    external_owner_name?: string;
    external_owner_phone?: string;
    external_furnishing?: string;
    allow_external_owner_mobile?: boolean;
    notes?: string;
  }) => request<MobileVisit>('/visits', { method: 'POST', body: JSON.stringify(data) }),

  // Follow-ups & Reminders (Phase 9)
  getFollowUps: (params: {
    range?: 'today' | 'upcoming' | 'overdue' | 'completed' | 'all';
    status?: string;
    entity_type?: 'enquiry' | 'property';
    enquiry_id?: string;
    property_id?: string;
    customer_id?: string;
    search?: string;
  } = {}) => {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '') {
        searchParams.append(key, String(val));
      }
    });
    return request<MobileFollowUpsResponse>(`/followups?${searchParams.toString()}`);
  },
  createFollowUp: (data: {
    entity_type?: 'enquiry' | 'property';
    enquiry_id?: string;
    property_id?: string;
    scheduled_at?: string;
    notes: string;
  }) => request<MobileFollowUp>('/followups', { method: 'POST', body: JSON.stringify(data) }),
  completeFollowUp: (
    followupId: string,
    data: {
      outcome: string;
      remarks?: string;
      next_followup_at?: string;
      next_followup_notes?: string;
    }
  ) => request<MobileFollowUp>(`/followups/${followupId}/complete`, { method: 'POST', body: JSON.stringify(data) }),
  rescheduleFollowUp: (followupId: string, newDate: string, reason: string) =>
    request<MobileFollowUp>(`/followups/${followupId}/reschedule`, {
      method: 'POST',
      body: JSON.stringify({ new_scheduled_at: newDate, reason }),
    }),
  cancelFollowUp: (followupId: string, reason: string) =>
    request<MobileFollowUp>(`/followups/${followupId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  addFollowUpNote: (
    followupId: string,
    data: { notes: string; outcome?: string; remarks?: string }
  ) =>
    request<MobileFollowUp>(`/followups/${followupId}/note`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateFollowUp: (
    followupId: string,
    data: { notes?: string; scheduled_at?: string; remarks?: string; outcome?: string }
  ) =>
    request<MobileFollowUp>(`/followups/${followupId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  // Tasks, Directives & Notifications (Phase 10)
  getTasks: (params: { status?: string; my_tasks?: boolean } = {}) => {
    const searchParams = new URLSearchParams();
    if (params.status) searchParams.append('status', params.status);
    if (params.my_tasks) searchParams.append('my_tasks', 'true');
    const qs = searchParams.toString() ? `?${searchParams.toString()}` : '';
    return request<{ items: MobileTask[]; total: number; pending_count: number; sla_breach_count: number }>(`/tasks${qs}`);
  },
  createTask: (data: any) =>
    request<MobileTask>('/tasks', { method: 'POST', body: JSON.stringify(data) }),
  updateTask: (taskId: string, data: any) =>
    request<MobileTask>(`/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteTask: (taskId: string) =>
    request<{ status: string; task_id: string }>(`/tasks/${taskId}`, { method: 'DELETE' }),
  acknowledgeTask: (taskId: string) =>
    request<MobileTask>(`/tasks/${taskId}/acknowledge`, { method: 'POST' }),
  completeTask: (taskId: string, remarks?: string, proofImageUrl?: string) =>
    request<MobileTask>(`/tasks/${taskId}/complete`, { method: 'POST', body: JSON.stringify({ remarks, proof_image_url: proofImageUrl || undefined }) }),
  getAnnouncements: () =>
    request<MobileAnnouncement[]>('/tasks/announcements/active'),
  updateAnnouncement: (id: string, data: { title?: string; body?: string; audience?: string; priority?: string }) =>
    request<MobileAnnouncement>(`/tasks/announcements/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteAnnouncement: (id: string) =>
    request<{ status: string; id: string }>(`/tasks/announcements/${id}`, { method: 'DELETE' }),
  dismissAnnouncement: (id: string) =>
    request<{ status: string; id: string }>(`/tasks/announcements/${id}/dismiss`, { method: 'POST' }),
  dismissAllAnnouncements: () =>
    request<{ status: string }>('/tasks/announcements/dismiss-all', { method: 'POST' }),
  getNotifications: (unreadOnly = false) => {
    const qs = unreadOnly ? '?unread_only=true' : '';
    return request<{ items: MobileNotification[]; total: number; unread_count: number }>(`/notifications${qs}`);
  },
  markNotificationRead: (id: string) =>
    request<{ detail: string }>(`/notifications/${id}/read`, { method: 'POST' }),
  markAllNotificationsRead: () =>
    request<{ message: string; detail: string }>('/notifications/read-all', { method: 'POST' }),
  unregisterPushToken: () =>
    request<{ message: string }>('/notifications/push-token', { method: 'DELETE' }),
  registerPushToken: (pushToken: string) =>
    request<{ detail: string }>('/notifications/push-token', {
      method: 'POST',
      body: JSON.stringify({ push_token: pushToken }),
    }),

  // Deal Close & Abort Lifecycle (Phase 11)
  closeEnquiryDeal: (enquiryId: string, data: any) =>
    request<any>(`/enquiries/${enquiryId}/close-deal`, { method: 'POST', body: JSON.stringify(data) }),
  verifyProperty: (propertyId: string, verified: boolean) =>
    request<any>(`/properties/${propertyId}/verify`, { method: 'POST', body: JSON.stringify({ is_verified: verified }) }),
  uploadVerificationMedia: (propertyId: string, data: { photos?: string[]; video_url?: string }) =>
    request<any>(`/properties/${propertyId}/verification-media`, { method: 'POST', body: JSON.stringify(data) }),
  revertPropertyVerification: (propertyId: string, reason: string) =>
    request<any>(`/properties/${propertyId}/revert-verification`, { method: 'POST', body: JSON.stringify({ reason }) }),
  updatePropertyVerificationChecklist: (
    propertyId: string,
    data: { photos_collected?: boolean; video_collected?: boolean; posted_listed?: boolean; drive_link?: string; youtube_link?: string; instagram_link?: string }
  ) =>
    request<any>(`/properties/${propertyId}/verify-checklist`, { method: 'POST', body: JSON.stringify(data) }),
  updatePropertyPolicy: (
    propertyId: string,
    data: { policy_plan: 'none' | '15_days'; policy_agreement_signed?: boolean }
  ) =>
    request<any>(`/properties/${propertyId}/policy`, { method: 'PATCH', body: JSON.stringify(data) }),
  getPropertyTimeline: (propertyId: string) =>
    request<{ property_id: string; items: any[]; total: number }>(`/properties/${propertyId}/timeline`),
  claimEnquiry: (enquiryId: string) =>
    request<any>(`/enquiries/${enquiryId}/claim`, { method: 'POST' }),
  reassignEnquiry: (enquiryId: string, executiveId: string) =>
    request<any>(`/enquiries/${enquiryId}/reassign`, { method: 'POST', body: JSON.stringify({ executive_id: executiveId }) }),
  confirmVisit: (visitId: string) =>
    request<any>(`/visits/${visitId}/confirm`, { method: 'POST' }),
  getVisitTimeline: (visitId: string) =>
    request<{ visit_id: string; items: any[]; total: number }>(`/visits/${visitId}/timeline`),
  getMeetings: (params: { enquiry_id?: string; property_id?: string; status?: string } = {}) => {
    const sp = new URLSearchParams();
    if (params.enquiry_id) sp.append('enquiry_id', params.enquiry_id);
    if (params.property_id) sp.append('property_id', params.property_id);
    if (params.status) sp.append('status', params.status);
    const qs = sp.toString() ? `?${sp.toString()}` : '';
    return request<{ items: any[]; total: number }>(`/meetings${qs}`);
  },
  scheduleMeeting: (data: { enquiry_id: string; property_id: string; scheduled_at: string; location?: string; notes?: string; visit_id?: string; responsible_user_id?: string; responsible_user_name?: string }) =>
    request<any>('/meetings', { method: 'POST', body: JSON.stringify(data) }),
  assignMeeting: (meetingId: string, data: { responsible_user_id: string; notes?: string }) =>
    request<any>(`/meetings/${meetingId}/assign`, { method: 'POST', body: JSON.stringify(data) }),
  rescheduleMeeting: (meetingId: string, data: { scheduled_at: string; reason: string }) =>
    request<any>(`/meetings/${meetingId}/reschedule`, { method: 'POST', body: JSON.stringify(data) }),
  completeMeeting: (meetingId: string, data: { outcome: 'deal_closed' | 'meeting_fail' | 'meeting_followup'; reason?: string; notes?: string; token_amount?: number; token_notes?: string }) =>
    request<any>(`/meetings/${meetingId}/complete`, { method: 'POST', body: JSON.stringify(data) }),
  notifyExecutiveMeeting: (meetingId: string, data: { notes: string }) =>
    request<any>(`/meetings/${meetingId}/notify-executive`, { method: 'POST', body: JSON.stringify(data) }),
  getDeals: (params: { stage?: string; search?: string; page?: number; limit?: number } = {}) => {
    const sp = new URLSearchParams();
    if (params.stage) sp.append('stage', params.stage);
    if (params.search) sp.append('search', params.search);
    if (params.page) sp.append('page', String(params.page));
    if (params.limit) sp.append('limit', String(params.limit));
    const qs = sp.toString() ? `?${sp.toString()}` : '';
    return request<{ items: any[]; total: number; page: number; limit: number; pages: number }>(`/deals${qs}`);
  },
  updateDealChecklist: (dealId: string, data: any) =>
    request<any>(`/deals/${dealId}/checklist`, { method: 'PATCH', body: JSON.stringify(data) }),
  finalizeDeal: (dealId: string) =>
    request<any>(`/deals/${dealId}/finalize`, { method: 'POST' }),
  voidDealTenure: (dealId: string, data: { reason: string; void_type: 'before_lock_in' | 'after_lock_in'; relog_enquiry: boolean }) =>
    request<any>(`/deals/${dealId}/void-tenure`, { method: 'POST', body: JSON.stringify(data) }),
  requestDealAbort: (dealId: string, reason: string) =>
    request<any>(`/deals/${dealId}/abort-request`, { method: 'POST', body: JSON.stringify({ reason }) }),
  decideDealAbort: (dealId: string, approve: boolean, admin_notes?: string) =>
    request<any>(`/deals/${dealId}/abort-approve`, { method: 'POST', body: JSON.stringify({ approve, admin_notes }) }),
  updateDeal: (dealId: string, data: any) =>
    request<any>(`/deals/${dealId}`, { method: 'PATCH', body: JSON.stringify(data) }),
  updateAbortRequest: (dealId: string, data: { reason?: string; status?: string; admin_notes?: string }) =>
    request<any>(`/deals/${dealId}/abort-request`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteAbortRequest: (dealId: string) =>
    request<any>(`/deals/${dealId}/abort-request`, { method: 'DELETE' }),
  deleteDeal: (dealId: string) =>
    request<any>(`/deals/${dealId}`, { method: 'DELETE' }),
  deleteProperty: (propertyId: string) =>
    request<any>(`/properties/${propertyId}`, { method: 'DELETE' }),
  updateEnquiry: (enquiryId: string, data: any) =>
    request<any>(`/enquiries/${enquiryId}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteEnquiry: (enquiryId: string) =>
    request<any>(`/enquiries/${enquiryId}`, { method: 'DELETE' }),
  reassignVisit: (visitId: string, newAssignedTo: string) =>
    request<any>(`/visits/${visitId}/reassign`, { method: 'POST', body: JSON.stringify({ new_assigned_to: newAssignedTo }) }),
  updateVisitMobileVisibility: (visitId: string, data: { allow_customer_mobile?: boolean; allow_owner_mobile?: boolean; allow_external_owner_mobile?: boolean }) =>
    request<any>(`/visits/${visitId}/mobile-visibility`, { method: 'PATCH', body: JSON.stringify(data) }),
  updateEnquiryMobileVisibility: (enquiryId: string, allow_customer_mobile: boolean) =>
    request<any>(`/enquiries/${enquiryId}/mobile-visibility`, { method: 'PATCH', body: JSON.stringify({ allow_customer_mobile }) }),
  updatePropertyMobileVisibility: (propertyId: string, allow_owner_mobile: boolean) =>
    request<any>(`/properties/${propertyId}/mobile-visibility`, { method: 'PATCH', body: JSON.stringify({ allow_owner_mobile }) }),
  deleteVisit: (visitId: string) =>
    request<any>(`/visits/${visitId}`, { method: 'DELETE' }),
  deleteMeeting: (meetingId: string) =>
    request<any>(`/meetings/${meetingId}`, { method: 'DELETE' }),
  getMeetingTimeline: (meetingId: string) =>
    request<{ meeting_id: string; items: any[] }>(`/meetings/${meetingId}/timeline`),
  getDealTimeline: (dealId: string) =>
    request<{ deal_id: string; items: any[] }>(`/deals/${dealId}/timeline`),
  getAuditLogs: (params: {
    search?: string;
    category?: string;
    entity_type?: string;
    entity_id?: string;
    actor_id?: string;
    include_admin?: boolean;
    page?: number;
    limit?: number;
    skip?: number;
  } = {}) => {
    const sp = new URLSearchParams();
    if (params.search) sp.append('search', params.search);
    if (params.category) sp.append('category', params.category);
    if (params.entity_type) sp.append('entity_type', params.entity_type);
    if (params.entity_id) sp.append('entity_id', params.entity_id);
    if (params.actor_id) sp.append('actor_id', params.actor_id);
    if (params.include_admin !== undefined) sp.append('include_admin', String(params.include_admin));
    if (params.page) sp.append('page', String(params.page));
    if (params.limit) sp.append('limit', String(params.limit));
    if (params.skip) sp.append('skip', String(params.skip));
    const qs = sp.toString() ? `?${sp.toString()}` : '';
    return request<{ items: any[]; total: number; page?: number; limit?: number; pages?: number }>(`/audit${qs}`);
  },
  deleteAuditLog: (logId: string) =>
    request<{ status: string; id: string }>(`/audit/${logId}`, { method: 'DELETE' }),
  getEmployeePerformance: (userId: string) =>
    request<any>(`/audit/employee-performance/${userId}`),
  get15DayPolicyProperties: () =>
    request<{ items: any[]; total: number }>('/audit/15-day-policy'),
  get15DayPolicyLifecycle: (propertyId: string) =>
    request<{ property: any; milestones: any[]; events: any[] }>(`/audit/15-day-policy/${propertyId}/lifecycle`),
  abortEnquiry: (enquiryId: string, data: { reason: string; final_remarks?: string; visit_id?: string }) =>
    request<any>(`/enquiries/${enquiryId}/abort`, { method: 'POST', body: JSON.stringify(data) }),
  closeVisitDeal: (visitId: string, data: { deal_amount?: number; final_remarks?: string } = {}) =>
    request<any>(`/visits/${visitId}/close-deal`, { method: 'POST', body: JSON.stringify(data) }),
  abortVisitDeal: (visitId: string, data: { reason: string; remarks?: string }) =>
    request<any>(`/visits/${visitId}/abort-deal`, { method: 'POST', body: JSON.stringify(data) }),

  // WhatsApp Integration (Phase 13 / PRD 5.20)
  logWhatsAppShare: (data: { property_id?: string; enquiry_id?: string; customer_phone?: string; share_channel?: string; message_excerpt?: string }) =>
    request<{ status: string; timestamp: string }>('/whatsapp/log-share', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getWhatsAppStatus: () =>
    request<{ is_configured: boolean; mode_a_manual_available: boolean; mode_b_direct_api_available: boolean; message: string }>('/whatsapp/status'),
};
