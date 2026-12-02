import 'server-only';

import { Agent } from 'undici';
import { getCurrentJakartaYear } from '@/lib/hut-ri';
import { isValidIsoDate } from '@/lib/lomba-date';
import type {
  ActiveBannerResponse,
  BannerHutRiItem,
  BannerListResponse,
  BannerMutationResponse,
  BannerStatus,
} from '@/types/banner';

const backendDispatcher = new Agent({
  autoSelectFamily: true,
  autoSelectFamilyAttemptTimeout: 2_000,
  connectTimeout: 10_000,
});

export class BannerServiceError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly errors?: Record<string, string[]>,
  ) {
    super(message);
  }
}

function apiBase(): string {
  const base = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL;
  if (!base) throw new BannerServiceError(503, 'Layanan banner belum dikonfigurasi.');
  return base.replace(/\/$/, '');
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BannerServiceError(502, 'Respons layanan banner tidak valid. Silakan coba lagi.');
  }
  return value as Record<string, unknown>;
}

function positiveInteger(value: unknown): number {
  const num = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^\d+$/.test(value.trim())
      ? Number(value.trim())
      : Number.NaN;
  if (!Number.isSafeInteger(num) || num <= 0) {
    throw new BannerServiceError(502, 'Respons layanan banner tidak valid. Silakan coba lagi.');
  }
  return num;
}

function optionalPositiveInteger(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^\d+$/.test(value.trim())
      ? Number(value.trim())
      : Number.NaN;
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

function nonEmptyText(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new BannerServiceError(502, 'Respons layanan banner tidak valid. Silakan coba lagi.');
  }
  return value.trim();
}

function optionalText(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function normalizeImageUrl(value: unknown): string | null {
  const raw = optionalText(value);
  if (!raw) return null;
  if (raw.startsWith('/')) {
    return `${apiBase()}${raw}`;
  }
  return raw;
}

function normalizeDate(value: unknown, fallbackYear: number): string {
  if (typeof value === 'string') {
    const candidate = value.trim().slice(0, 10);
    if (isValidIsoDate(candidate)) return candidate;
  }
  return `${fallbackYear}-08-17`;
}

function normalizeStatus(value: unknown, defaultStatus: BannerStatus = 'Nonaktif'): BannerStatus {
  if (typeof value === 'string') {
    const lower = value.trim().toLocaleLowerCase('id-ID');
    if (lower === 'aktif') return 'Aktif';
    if (lower === 'nonaktif') return 'Nonaktif';
  }
  return defaultStatus;
}

export function normalizeBannerItem(
  value: unknown,
  defaultStatus: BannerStatus = 'Nonaktif',
): BannerHutRiItem {
  const item = record(value);
  const idBanner = positiveInteger(item.id_banner ?? item.id);
  const rawDateYear = typeof item.tanggal_pelaksanaan === 'string' && /^\d{4}/.test(item.tanggal_pelaksanaan.trim())
    ? Number(item.tanggal_pelaksanaan.trim().slice(0, 4))
    : null;
  const tahun =
    optionalPositiveInteger(item.tahun) ??
    (rawDateYear && rawDateYear >= 1945 && rawDateYear <= 2100 ? rawDateYear : getCurrentJakartaYear());

  return {
    id_banner: idBanner,
    id_periode: optionalPositiveInteger(item.id_periode),
    id_logo: optionalPositiveInteger(item.id_logo),
    tahun,
    judul: nonEmptyText(item.judul),
    deskripsi: optionalText(item.deskripsi),
    tanggal_pelaksanaan: normalizeDate(item.tanggal_pelaksanaan, tahun),
    gambar: normalizeImageUrl(item.gambar),
    status: normalizeStatus(item.status, defaultStatus),
    created_at: optionalText(item.created_at),
    updated_at: optionalText(item.updated_at),
  };
}

function readEnvelope(value: unknown): Record<string, unknown> {
  const envelope = record(value);
  if (envelope.success !== true) {
    throw new BannerServiceError(502, 'Respons layanan banner tidak valid. Silakan coba lagi.');
  }
  return envelope;
}

async function performRequest(
  endpoint: string,
  options: { token?: string; method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: BodyInit } = {},
): Promise<unknown> {
  const method = options.method ?? 'GET';
  let response: Response;
  try {
    const headers = new Headers({ Accept: 'application/json' });
    if (options.token) {
      headers.set('Authorization', `Bearer ${options.token}`);
    }
    response = await fetch(`${apiBase()}${endpoint}`, {
      method,
      headers,
      body: options.body,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(options.body instanceof FormData ? 30_000 : 15_000),
      dispatcher: backendDispatcher,
    } as RequestInit & { dispatcher: Agent });
  } catch (error) {
    const cause = error instanceof Error ? error.cause : undefined;
    const code = cause && typeof cause === 'object' && 'code' in cause ? cause.code : undefined;
    console.warn('[banner/backend] connection failed', {
      endpoint: endpoint.replace(/\/\d+/g, '/:id').split('?')[0],
      code: typeof code === 'string' && /^[A-Z_]{1,64}$/.test(code) ? code
        : error instanceof Error && error.name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK_ERROR',
    });
    throw new BannerServiceError(503, 'Layanan banner belum dapat dihubungi. Silakan coba lagi.');
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new BannerServiceError(502, 'Respons layanan banner tidak valid. Silakan coba lagi.');
  }

  if (!response.ok) {
    const errObj = body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
    const backendMsg = typeof errObj.message === 'string' && errObj.message.trim()
      ? errObj.message.trim()
      : null;
    const errors = errObj.errors && typeof errObj.errors === 'object' && !Array.isArray(errObj.errors)
      ? (errObj.errors as Record<string, string[]>)
      : undefined;

    const fallbacks: Record<number, string> = {
      401: 'Sesi telah berakhir. Silakan masuk kembali.',
      403: 'Akses ditolak. Fitur ini hanya untuk Admin.',
      404: 'Data banner tidak ditemukan.',
      422: 'Data banner tidak valid. Periksa kembali isian Anda.',
      429: 'Terlalu banyak permintaan. Tunggu sebentar sebelum mencoba lagi.',
    };
    throw new BannerServiceError(
      response.status,
      backendMsg ?? fallbacks[response.status] ?? 'Layanan banner sedang bermasalah. Silakan coba lagi.',
      errors,
    );
  }

  return body;
}

export async function backendGetActiveBanner(): Promise<ActiveBannerResponse> {
  const envelope = readEnvelope(await performRequest('/api/banner-hut-ri/aktif'));
  return {
    success: true,
    message: optionalText(envelope.message) ?? 'Banner HUT RI aktif berhasil diambil.',
    data: envelope.data == null ? null : normalizeBannerItem(envelope.data, 'Aktif'),
  };
}

export async function backendGetAdminBanners(
  token: string,
  options?: { search?: string; status?: BannerStatus },
): Promise<BannerListResponse> {
  const params = new URLSearchParams();
  if (options?.search?.trim()) params.set('search', options.search.trim());
  if (options?.status === 'Aktif' || options?.status === 'Nonaktif') {
    params.set('status', options.status);
  }
  const query = params.toString() ? `?${params.toString()}` : '';
  const envelope = readEnvelope(await performRequest(`/api/admin/banner-hut-ri${query}`, { token }));
  const rawList = Array.isArray(envelope.data) ? envelope.data : [];
  return {
    success: true,
    message: optionalText(envelope.message) ?? 'Daftar banner HUT RI berhasil diambil.',
    data: rawList.map((item) => normalizeBannerItem(item)),
  };
}

export async function backendCreateAdminBanner(
  token: string,
  formData: FormData,
): Promise<BannerMutationResponse> {
  const envelope = readEnvelope(
    await performRequest('/api/admin/banner-hut-ri', {
      token,
      method: 'POST',
      body: formData,
    }),
  );
  return {
    success: true,
    message: optionalText(envelope.message) ?? 'Banner HUT RI berhasil ditambahkan.',
    data: envelope.data == null ? null : normalizeBannerItem(envelope.data, 'Aktif'),
  };
}

export async function backendUpdateAdminBanner(
  token: string,
  idBanner: number,
  formData: FormData,
): Promise<BannerMutationResponse> {
  const envelope = readEnvelope(
    await performRequest(`/api/admin/banner-hut-ri/${idBanner}`, {
      token,
      method: 'POST',
      body: formData,
    }),
  );
  return {
    success: true,
    message: optionalText(envelope.message) ?? 'Banner HUT RI berhasil diperbarui.',
    data: envelope.data == null ? null : normalizeBannerItem(envelope.data, 'Aktif'),
  };
}

export async function backendActivateAdminBanner(
  token: string,
  idBanner: number,
): Promise<BannerMutationResponse> {
  const envelope = readEnvelope(
    await performRequest(`/api/admin/banner-hut-ri/${idBanner}/aktif`, {
      token,
      method: 'PATCH',
    }),
  );
  return {
    success: true,
    message: optionalText(envelope.message) ?? 'Banner HUT RI berhasil diaktifkan.',
    data: envelope.data == null ? null : normalizeBannerItem(envelope.data, 'Aktif'),
  };
}

export async function backendDeleteAdminBanner(
  token: string,
  idBanner: number,
): Promise<BannerMutationResponse> {
  const envelope = readEnvelope(
    await performRequest(`/api/admin/banner-hut-ri/${idBanner}`, {
      token,
      method: 'DELETE',
    }),
  );
  return {
    success: true,
    message: optionalText(envelope.message) ?? 'Banner HUT RI berhasil dihapus.',
    data: null,
  };
}

