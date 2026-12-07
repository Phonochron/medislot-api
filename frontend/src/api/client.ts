import type { Envelope } from './types';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
  ) {
    super(code);
  }
}
type Options = {
  method?: 'GET' | 'POST' | 'PATCH';
  body?: unknown;
  token?: string;
  signal?: AbortSignal;
};
const base = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(
  /\/$/,
  '',
);

export async function request<T>(
  path: string,
  { method = 'GET', body, token, signal }: Options = {},
): Promise<Envelope<T>> {
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'omit',
      cache: 'no-store',
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(20000)])
        : AbortSignal.timeout(20000),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(
      0,
      method === 'GET' ? 'NETWORK_ERROR' : 'RESULT_UNKNOWN',
    );
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code =
      payload &&
      typeof payload === 'object' &&
      'code' in payload &&
      typeof payload.code === 'string'
        ? payload.code
        : 'UNKNOWN_ERROR';
    throw new ApiError(response.status, code);
  }
  if (
    !payload ||
    typeof payload !== 'object' ||
    !('success' in payload) ||
    payload.success !== true ||
    !('data' in payload)
  )
    throw new ApiError(502, 'INVALID_RESPONSE');
  return payload as Envelope<T>;
}

export function queryString(
  input: Record<string, string | number | undefined>,
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(input))
    if (value !== undefined && value !== '') query.set(key, String(value));
  const result = query.toString();
  return result ? `?${result}` : '';
}

const messages: Record<string, string> = {
  ACCOUNT_CREATED_LOGIN_FAILED:
    'Akun berhasil dibuat, tetapi belum dapat masuk. Coba lagi dengan email yang sama atau gunakan halaman Masuk.',
  INVALID_CREDENTIALS:
    'Email atau kata sandi tidak sesuai, atau akun belum aktif.',
  EMAIL_ALREADY_EXISTS:
    'Email ini sudah terdaftar. Silakan masuk dengan akun Anda.',
  UNAUTHENTICATED: 'Sesi Anda berakhir. Silakan masuk kembali.',
  FORBIDDEN: 'Akun Anda tidak memiliki akses untuk tindakan ini.',
  RESOURCE_NOT_FOUND: 'Data tidak tersedia atau Anda tidak memiliki akses.',
  SLOT_UNAVAILABLE:
    'Jadwal ini baru saja diambil atau tidak lagi tersedia. Silakan pilih jadwal lain.',
  PATIENT_TIME_CONFLICT:
    'Anda sudah memiliki appointment pada waktu yang bertabrakan. Pilih waktu lain.',
  PARTICIPANT_INACTIVE:
    'Akun pasien atau dokter tidak aktif. Appointment belum dapat dibuat.',
  APPOINTMENT_TIME_RESTRICTION:
    'Batas waktu tindakan ini sudah lewat. Periksa kembali jadwal Anda.',
  INVALID_STATE_TRANSITION:
    'Status appointment sudah berubah. Muat ulang untuk melihat kondisi terbaru.',
  VALIDATION_ERROR: 'Periksa kembali isian Anda. Ada data yang tidak sesuai.',
  RATE_LIMIT_EXCEEDED:
    'Terlalu banyak permintaan. Tunggu sebentar sebelum mencoba lagi.',
  DATABASE_UNAVAILABLE:
    'Layanan sedang tidak tersedia. Silakan coba kembali sebentar lagi.',
  TRANSACTION_RETRY_EXHAUSTED:
    'Layanan sedang sibuk. Periksa status appointment sebelum mencoba kembali.',
  NETWORK_ERROR:
    'Tidak dapat terhubung. Periksa koneksi Anda lalu coba kembali.',
  RESULT_UNKNOWN:
    'Koneksi terputus dan hasil tindakan belum dapat dipastikan. Periksa Appointment saya sebelum mencoba kembali.',
};
export function errorMessage(error: unknown): string {
  return error instanceof ApiError
    ? messages[error.code] || 'Permintaan belum berhasil. Silakan coba kembali.'
    : 'Terjadi kendala. Silakan coba kembali.';
}
