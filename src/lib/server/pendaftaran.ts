import 'server-only';

import { Agent } from 'undici';
import { isValidIsoDate } from '@/lib/lomba-date';
import type {
  AnggotaTim,
  BatalkanPendaftaranResponse,
  InfoTim,
  RingkasanLombaPendaftaran,
  RiwayatJadwalLomba,
  RiwayatPendaftaran,
  RiwayatPendaftaranResponse,
} from '@/types/pendaftaran';

const backendDispatcher = new Agent({
  autoSelectFamily: true,
  autoSelectFamilyAttemptTimeout: 2_000,
  connectTimeout: 10_000,
});

export class PendaftaranServiceError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

function invalidResponse(): never {
  throw new PendaftaranServiceError(502, 'Respons layanan pendaftaran tidak valid. Silakan coba lagi.');
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalidResponse();
  return value as Record<string, unknown>;
}

function integer(value: unknown): number {
  if (!Number.isInteger(value)) invalidResponse();
  return value as number;
}

function optionalNullableInteger(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    if (Number.isSafeInteger(parsed)) return parsed;
  }
  if (!Number.isInteger(value)) invalidResponse();
  return value as number;
}

function nonEmptyString(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) invalidResponse();
  return value;
}

function nullableString(value: unknown): string | null {
  if (value !== null && typeof value !== 'string') invalidResponse();
  return value as string | null;
}

function optionalNullableString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') invalidResponse();
  return value.trim() ? value : null;
}

function optionalTextOrNumber(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'string' && value.trim()) return value.trim();
  return null;
}

function isoTimestamp(value: unknown): string {
  const result = nonEmptyString(value);
  if (Number.isNaN(Date.parse(result))) invalidResponse();
  return result;
}

function isoDateFromBackend(value: unknown): string {
  const result = nonEmptyString(value).slice(0, 10);
  if (!isValidIsoDate(result)) invalidResponse();
  return result;
}

function nullableTime(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(value)) invalidResponse();
  return value;
}

function schedule(value: unknown): RiwayatJadwalLomba {
  const item = record(value);
  return {
    id_jadwal: integer(item.id_jadwal),
    tanggal: isoDateFromBackend(item.tanggal),
    waktu_mulai: nullableTime(item.waktu_mulai),
    waktu_selesai: nullableTime(item.waktu_selesai),
    lokasi: nullableString(item.lokasi),
  };
}

function competition(value: unknown): RingkasanLombaPendaftaran {
  const item = record(value);
  if (item.jenis_pendaftaran !== 'Individu' && item.jenis_pendaftaran !== 'Beregu') invalidResponse();
  if (!Array.isArray(item.jadwal)) invalidResponse();

  let kategori = null;
  if (item.kategori !== null) {
    const rawCategory = record(item.kategori);
    kategori = {
      id_kategori: integer(rawCategory.id_kategori),
      nama_kategori: nonEmptyString(rawCategory.nama_kategori),
    };
  }

  return {
    id_lomba: integer(item.id_lomba),
    nama_lomba: nonEmptyString(item.nama_lomba),
    jenis_pendaftaran: item.jenis_pendaftaran,
    kategori,
    jadwal: item.jadwal.map(schedule),
  };
}

function optionalRecord(value: unknown): Record<string, unknown> | null {
  if (value === null || value === undefined || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function parseTeamMember(value: unknown, index: number): AnggotaTim {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return {
      id_warga: null,
      nama: trimmed || `Anggota ${index + 1}`,
      no_hp: null,
      rt: null,
      rw: null,
      peran: null,
      status: null,
    };
  }

  const raw = record(value);
  const wargaObj = optionalRecord(raw.warga);
  const rtObj = optionalRecord(raw.rt) ?? optionalRecord(wargaObj?.rt);
  const rwObj = optionalRecord(raw.rw) ?? optionalRecord(wargaObj?.rw);

  const nama =
    optionalTextOrNumber(raw.nama) ??
    optionalTextOrNumber(raw.nama_warga) ??
    optionalTextOrNumber(raw.nama_lengkap) ??
    optionalTextOrNumber(raw.nama_peserta) ??
    optionalTextOrNumber(wargaObj?.nama) ??
    optionalTextOrNumber(wargaObj?.nama_warga) ??
    optionalTextOrNumber(wargaObj?.nama_lengkap) ??
    `Anggota ${index + 1}`;

  const rtValue =
    optionalTextOrNumber(raw.nomor_rt) ??
    optionalTextOrNumber(raw.rt) ??
    optionalTextOrNumber(rtObj?.nomor_rt) ??
    optionalTextOrNumber(wargaObj?.nomor_rt) ??
    optionalTextOrNumber(wargaObj?.rt);

  const rwValue =
    optionalTextOrNumber(raw.nomor_rw) ??
    optionalTextOrNumber(raw.rw) ??
    optionalTextOrNumber(rwObj?.nomor_rw) ??
    optionalTextOrNumber(wargaObj?.nomor_rw) ??
    optionalTextOrNumber(wargaObj?.rw);

  const isLeader = raw.is_ketua === true || raw.ketua === true || raw.is_leader === true;
  const peran =
    optionalTextOrNumber(raw.peran) ??
    optionalTextOrNumber(raw.role) ??
    optionalTextOrNumber(raw.jabatan) ??
    (isLeader ? 'Ketua Tim' : null);

  return {
    id_warga: optionalNullableInteger(raw.id_warga ?? wargaObj?.id_warga ?? raw.id_anggota ?? raw.id),
    nama,
    no_hp: optionalTextOrNumber(raw.no_hp ?? raw.no_telp ?? wargaObj?.no_hp ?? wargaObj?.no_telp),
    rt: rtValue,
    rw: rwValue,
    peran,
    status: optionalTextOrNumber(raw.status ?? raw.status_pendaftaran),
  };
}

function parseInfoTim(
  value: unknown,
  rootStatusTim: string | null,
  fallbackMembers: unknown[],
): InfoTim | null {
  if (value === null || value === undefined) return null;
  const raw = record(value);

  if (raw.anggota_tim !== undefined && raw.anggota_tim !== null && !Array.isArray(raw.anggota_tim)) {
    invalidResponse();
  }
  const rawMembers = Array.isArray(raw.anggota_tim) ? raw.anggota_tim : fallbackMembers;

  return {
    id_tim: optionalNullableInteger(raw.id_tim),
    nama_tim: optionalNullableString(raw.nama_tim),
    status_tim: optionalNullableString(raw.status_tim) ?? rootStatusTim,
    anggota_tim: rawMembers.map(parseTeamMember),
  };
}

function registration(value: unknown): RiwayatPendaftaran {
  const item = record(value);
  if (item.anggota !== undefined && item.anggota !== null && !Array.isArray(item.anggota)) {
    invalidResponse();
  }
  const fallbackMembers = Array.isArray(item.anggota) ? item.anggota : [];
  const rootStatusTim = optionalNullableString(item.status_tim);
  const infoTim = parseInfoTim(item.info_tim, rootStatusTim, fallbackMembers);
  const idTim = infoTim?.id_tim ?? optionalNullableInteger(item.id_tim);
  const namaTim = infoTim?.nama_tim ?? optionalNullableString(item.nama_tim);
  const statusTim = rootStatusTim ?? infoTim?.status_tim ?? null;

  return {
    id_pendaftaran: integer(item.id_pendaftaran),
    tanggal_daftar: isoTimestamp(item.tanggal_daftar),
    status: nonEmptyString(item.status),
    catatan: nullableString(item.catatan),
    id_tim: idTim,
    nama_tim: namaTim,
    status_tim: statusTim,
    jumlah_anggota: infoTim ? infoTim.anggota_tim.length : fallbackMembers.length,
    info_tim: infoTim,
    lomba: competition(item.lomba),
  };
}

export function readRiwayatPendaftaranResponse(value: unknown): RiwayatPendaftaranResponse {
  const response = record(value);
  if (response.success !== true || !Array.isArray(response.data)) invalidResponse();
  return {
    success: true,
    message: nonEmptyString(response.message),
    data: response.data.map(registration),
  };
}

export async function backendRiwayatPendaftaran(token: string): Promise<RiwayatPendaftaranResponse> {
  const base = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL;
  if (!base) throw new PendaftaranServiceError(503, 'Layanan pendaftaran belum dikonfigurasi.');

  let response: Response;
  try {
    response = await fetch(`${base.replace(/\/$/, '')}/api/warga/pendaftaran`, {
      method: 'GET',
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
      dispatcher: backendDispatcher,
    } as RequestInit & { dispatcher: Agent });
  } catch (error) {
    const cause = error instanceof Error ? error.cause : undefined;
    const code = cause && typeof cause === 'object' && 'code' in cause ? cause.code : undefined;
    console.warn('[pendaftaran/backend] connection failed', {
      code: typeof code === 'string' && /^[A-Z_]{1,64}$/.test(code) ? code
        : error instanceof Error && error.name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK_ERROR',
    });
    throw new PendaftaranServiceError(503, 'Layanan pendaftaran belum dapat dihubungi. Silakan coba lagi.');
  }

  if (!response.ok) {
    const messages: Record<number, string> = {
      401: 'Sesi telah berakhir. Silakan masuk kembali.',
      403: 'Akun tidak terhubung dengan data warga.',
      429: 'Terlalu banyak permintaan. Tunggu sebentar sebelum mencoba lagi.',
    };
    throw new PendaftaranServiceError(messages[response.status] ? response.status : 502,
      messages[response.status] ?? 'Layanan pendaftaran sedang bermasalah. Silakan coba lagi.');
  }

  let body: unknown;
  try { body = await response.json(); } catch { invalidResponse(); }
  return readRiwayatPendaftaranResponse(body);
}

export async function backendBatalkanPendaftaran(
  token: string,
  idPendaftaran: number,
): Promise<BatalkanPendaftaranResponse> {
  const base = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL;
  if (!base) throw new PendaftaranServiceError(503, 'Layanan pendaftaran belum dikonfigurasi.');

  let response: Response;
  try {
    response = await fetch(`${base.replace(/\/$/, '')}/api/warga/pendaftaran/${idPendaftaran}`, {
      method: 'DELETE',
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
      dispatcher: backendDispatcher,
    } as RequestInit & { dispatcher: Agent });
  } catch (error) {
    const cause = error instanceof Error ? error.cause : undefined;
    const code = cause && typeof cause === 'object' && 'code' in cause ? cause.code : undefined;
    console.warn('[pendaftaran/backend] cancellation failed', {
      code: typeof code === 'string' && /^[A-Z_]{1,64}$/.test(code) ? code
        : error instanceof Error && error.name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK_ERROR',
    });
    throw new PendaftaranServiceError(503, 'Pembatalan belum dapat diproses. Silakan coba lagi.');
  }

  if (!response.ok) {
    let backendMessage: string | undefined;
    try {
      const errBody = await response.json();
      if (errBody && typeof errBody === 'object' && typeof (errBody as Record<string, unknown>).message === 'string') {
        backendMessage = (errBody as Record<string, unknown>).message as string;
      }
    } catch {
      // ignore
    }

    const messages: Record<number, string> = {
      401: 'Sesi telah berakhir. Silakan masuk kembali.',
      403: 'Anda tidak dapat membatalkan pendaftaran ini.',
      404: 'Pendaftaran tidak ditemukan.',
      422: 'Pendaftaran ini sudah tidak dapat dibatalkan.',
      429: 'Terlalu banyak permintaan. Tunggu sebentar sebelum mencoba lagi.',
    };
    throw new PendaftaranServiceError(
      messages[response.status] ? response.status : 502,
      backendMessage ?? messages[response.status] ?? 'Layanan pendaftaran sedang bermasalah. Silakan coba lagi.',
    );
  }

  let body: unknown;
  try { body = await response.json(); } catch { invalidResponse(); }
  const result = record(body);
  if (result.success !== true) invalidResponse();
  return { success: true, message: nonEmptyString(result.message) };
}
