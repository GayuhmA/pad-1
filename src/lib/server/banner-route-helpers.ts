import 'server-only';

import type { NextRequest } from 'next/server';
import { isValidIsoDate } from '@/lib/lomba-date';
import { AuthServiceError, requireSameOrigin, SESSION_COOKIE, sessionResponse } from '@/lib/server/auth';
import { BannerServiceError } from '@/lib/server/banner';

const MAX_BANNER_SIZE = 5 * 1024 * 1024;
const ALLOWED_BANNER_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function requireBannerSession(request: NextRequest, isMutation = false): string {
  if (isMutation) requireSameOrigin(request);
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (!token) throw new BannerServiceError(401, 'Silakan masuk untuk melanjutkan.');
  return token;
}

export function parseBannerId(rawId: string): number {
  if (!/^\d+$/.test(rawId)) {
    throw new BannerServiceError(400, 'ID banner tidak valid.');
  }
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new BannerServiceError(400, 'ID banner tidak valid.');
  }
  return id;
}

export async function buildValidatedBannerFormData(
  request: NextRequest,
  mode: 'create' | 'update',
): Promise<FormData> {
  let incoming: FormData;
  try {
    incoming = await request.formData();
  } catch {
    throw new BannerServiceError(400, 'Format data banner tidak valid.');
  }

  const outbound = new FormData();
  const rawJudul = incoming.get('judul');
  const rawDeskripsi = incoming.get('deskripsi');
  const rawTanggal = incoming.get('tanggal_pelaksanaan');
  const rawTahun = incoming.get('tahun');
  const rawPeriode = incoming.get('id_periode');
  const rawLogo = incoming.get('id_logo');
  const rawStatus = incoming.get('status');
  const rawGambar = incoming.get('gambar');

  if (mode === 'create' || rawJudul !== null) {
    const judul = typeof rawJudul === 'string' ? rawJudul.trim() : '';
    if (!judul || judul.length > 150) {
      throw new BannerServiceError(422, 'Judul banner wajib diisi maksimal 150 karakter.');
    }
    outbound.set('judul', judul);
  }

  if (rawDeskripsi !== null) {
    if (typeof rawDeskripsi !== 'string') {
      throw new BannerServiceError(422, 'Deskripsi banner tidak valid.');
    }
    outbound.set('deskripsi', rawDeskripsi.trim());
  }

  let parsedTanggal: string | null = null;
  if (mode === 'create' || rawTanggal !== null) {
    const tanggal = typeof rawTanggal === 'string' ? rawTanggal.trim() : '';
    if (!isValidIsoDate(tanggal)) {
      throw new BannerServiceError(422, 'Tanggal pelaksanaan wajib menggunakan format YYYY-MM-DD yang valid.');
    }
    parsedTanggal = tanggal;
    outbound.set('tanggal_pelaksanaan', tanggal);
  }

  if (rawPeriode !== null && typeof rawPeriode === 'string' && rawPeriode.trim() !== '') {
    const periodeStr = rawPeriode.trim();
    if (!/^\d+$/.test(periodeStr) || Number(periodeStr) <= 0) {
      throw new BannerServiceError(422, 'ID periode tidak valid.');
    }
    outbound.set('id_periode', periodeStr);
  } else if (mode === 'create' || rawTahun !== null) {
    const tahunInput = typeof rawTahun === 'string' ? rawTahun.trim() : '';
    const effectiveTahunStr = tahunInput || (parsedTanggal ? parsedTanggal.slice(0, 4) : '');
    const tahun = /^\d{4}$/.test(effectiveTahunStr) ? Number(effectiveTahunStr) : Number.NaN;
    if (!Number.isSafeInteger(tahun) || tahun < 1945 || tahun > 2100) {
      throw new BannerServiceError(422, 'Tahun banner harus berupa 4 digit angka yang valid.');
    }
    outbound.set('tahun', String(tahun));
  }

  if (rawLogo !== null && typeof rawLogo === 'string' && rawLogo.trim() !== '') {
    const logoStr = rawLogo.trim();
    if (!/^\d+$/.test(logoStr) || Number(logoStr) <= 0) {
      throw new BannerServiceError(422, 'ID logo tidak valid.');
    }
    outbound.set('id_logo', logoStr);
  }

  if (rawStatus !== null) {
    const status = typeof rawStatus === 'string' ? rawStatus.trim() : '';
    if (status !== 'Aktif' && status !== 'Nonaktif') {
      throw new BannerServiceError(422, 'Status banner harus Aktif atau Nonaktif.');
    }
    outbound.set('status', status);
  } else if (mode === 'create') {
    outbound.set('status', 'Aktif');
  }

  if (rawGambar !== null && rawGambar instanceof File && rawGambar.size > 0) {
    if (rawGambar.size > MAX_BANNER_SIZE || !ALLOWED_BANNER_TYPES.has(rawGambar.type)) {
      throw new BannerServiceError(422, 'Gambar banner harus berupa JPG, PNG, atau WebP maksimal 5 MB.');
    }
    outbound.set('gambar', rawGambar, rawGambar.name);
  }

  if (mode === 'update' && [...outbound.keys()].length === 0) {
    throw new BannerServiceError(422, 'Minimal satu perubahan data banner wajib diisi.');
  }

  return outbound;
}

export function handleBannerRouteError(error: unknown, fallbackMessage: string) {
  if (error instanceof BannerServiceError) {
    return sessionResponse(
      { message: error.message, ...(error.errors ? { errors: error.errors } : {}) },
      error.status,
    );
  }
  if (error instanceof AuthServiceError) {
    return sessionResponse({ message: error.message }, error.status);
  }
  return sessionResponse({ message: fallbackMessage }, 500);
}

