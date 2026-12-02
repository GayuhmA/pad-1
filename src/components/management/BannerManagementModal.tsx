'use client';

import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Modal } from '@/components/Modal';
import { Icon } from '@/components/management/ManagementDashboard';
import { broadcastBannerChanged, useActiveBanner } from '@/hooks/use-active-banner';
import { ApiRequestError } from '@/lib/api/client';
import {
  createManagementBanner,
  getManagementBanners,
  updateManagementBanner,
} from '@/lib/api/banner';
import { getCurrentJakartaYear, getHutRiNumber, splitBannerTitleHighlight } from '@/lib/hut-ri';
import { isValidIsoDate } from '@/lib/lomba-date';
import { STALE_TIME } from '@/lib/query-client';
import { queryKeys } from '@/lib/query-keys';
import type { BannerHutRiItem } from '@/types/banner';

interface BannerManagementModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface BannerFormProps {
  targetBanner: BannerHutRiItem | null;
  onClose: () => void;
  onSaved: (message: string, savedBanner: BannerHutRiItem | null) => void;
  notice: string | null;
}

function BannerForm({ targetBanner, onClose, onSaved, notice }: BannerFormProps) {
  const defaultYear = getCurrentJakartaYear();
  const hutRiNumber = getHutRiNumber();

  const [judul, setJudul] = useState(
    () => targetBanner?.judul ?? `Semarak HUT RI ke-${hutRiNumber}`,
  );
  const [deskripsi, setDeskripsi] = useState(
    () => (targetBanner ? (targetBanner.deskripsi ?? '') : 'Nusantara Bersuka, Indonesia Berjaya'),
  );
  const [tanggalPelaksanaan, setTanggalPelaksanaan] = useState(
    () => targetBanner?.tanggal_pelaksanaan ?? `${defaultYear}-08-17`,
  );
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const previewTitle = judul.trim() || `Semarak HUT RI ke-${hutRiNumber}`;
  const previewDescription = deskripsi.trim();
  const previewParts = splitBannerTitleHighlight(previewTitle);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setFormError(null);

    const trimmedJudul = judul.trim();
    if (!trimmedJudul || trimmedJudul.length > 150) {
      setFormError('Judul banner wajib diisi maksimal 150 karakter.');
      return;
    }

    const trimmedTanggal = tanggalPelaksanaan.trim();
    if (!isValidIsoDate(trimmedTanggal)) {
      setFormError('Tanggal pelaksanaan wajib diisi dengan format yang valid.');
      return;
    }

    const parsedYear = Number(trimmedTanggal.slice(0, 4));
    if (!Number.isSafeInteger(parsedYear) || parsedYear < 1945 || parsedYear > 2100) {
      setFormError('Tahun pada tanggal pelaksanaan harus antara 1945 dan 2100.');
      return;
    }

    const formData = new FormData();
    formData.set('judul', trimmedJudul);
    formData.set('deskripsi', deskripsi.trim());
    formData.set('tanggal_pelaksanaan', trimmedTanggal);
    formData.set('tahun', String(parsedYear));
    formData.set('status', 'Aktif');

    setSubmitting(true);
    try {
      const response = targetBanner
        ? await updateManagementBanner(targetBanner.id_banner, formData)
        : await createManagementBanner(formData);
      onSaved(response.message, response.data);
    } catch (error) {
      setFormError(
        error instanceof ApiRequestError
          ? error.message
          : 'Banner gagal disimpan. Silakan coba lagi.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="space-y-5">
      {/* Live Preview */}
      <div className="space-y-2">
        <p className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">
          Pratinjau Banner Beranda
        </p>
        <div className="relative flex min-h-32 items-center overflow-hidden rounded-2xl border border-primary-100 bg-white px-6 py-5 shadow-2xs">
          <div className="relative z-10 max-w-[82%]">
            <p className="text-xl leading-tight font-bold text-neutral-900 sm:text-2xl">
              {previewParts.prefix}
              {previewParts.highlight && (
                <span className="text-primary-600">{previewParts.highlight}</span>
              )}
              {previewParts.suffix}
            </p>
            {previewDescription && (
              <p className="mt-1.5 text-xs text-neutral-500 sm:text-sm">
                {previewDescription}
              </p>
            )}
          </div>
          <div className="pointer-events-none absolute top-1/2 -right-2 -translate-y-1/2 select-none">
            <span className="text-[84px] leading-none font-bold text-primary-100 sm:text-[108px]">
              {hutRiNumber}
            </span>
          </div>
        </div>
      </div>

      {notice && (
        <p role="status" className="rounded-xl border border-success-100 bg-success-10 px-4 py-3 text-xs font-semibold text-success-200">
          {notice}
        </p>
      )}
      {formError && (
        <p role="alert" className="rounded-xl border border-error-100/25 bg-error-10 px-4 py-3 text-xs font-semibold text-error-100">
          {formError}
        </p>
      )}

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label htmlFor="banner-judul-input" className="text-sm font-medium text-neutral-700">
            Judul Banner <span className="text-primary-600">*</span>
          </label>
          <span className="text-xs text-neutral-400">{judul.length}/150</span>
        </div>
        <input
          id="banner-judul-input"
          type="text"
          maxLength={150}
          required
          value={judul}
          onChange={(event) => setJudul(event.target.value)}
          placeholder={`Contoh: Semarak HUT RI ke-${hutRiNumber}`}
          className="h-11 w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-neutral-900 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100"
        />
        <p className="mt-1 text-xs text-neutral-400">
          Teks seperti <span className="font-semibold text-primary-600">ke-{hutRiNumber}</span> otomatis ditampilkan berwarna merah.
        </p>
      </div>

      <div>
        <label htmlFor="banner-deskripsi-input" className="mb-1.5 block text-sm font-medium text-neutral-700">
          Tagline / Deskripsi
        </label>
        <textarea
          id="banner-deskripsi-input"
          rows={2}
          value={deskripsi}
          onChange={(event) => setDeskripsi(event.target.value)}
          placeholder="Contoh: Nusantara Bersuka, Indonesia Berjaya"
          className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-neutral-900 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100"
        />
      </div>

      <div>
        <label htmlFor="banner-tanggal-input" className="mb-1.5 block text-sm font-medium text-neutral-700">
          Tanggal Pelaksanaan <span className="text-primary-600">*</span>
        </label>
        <input
          id="banner-tanggal-input"
          type="date"
          required
          value={tanggalPelaksanaan}
          onChange={(event) => setTanggalPelaksanaan(event.target.value)}
          className="h-11 w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-neutral-900 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100"
        />
        <p className="mt-1 text-xs text-neutral-400">
          Angka <span className="font-semibold">{hutRiNumber}</span> di latar belakang Beranda tetap bertambah otomatis setiap tahun.
        </p>
      </div>

      <div className="flex flex-col-reverse gap-2.5 border-t border-neutral-100 pt-4 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          className="min-h-10 rounded-xl border border-neutral-200 bg-white px-4 text-sm font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
        >
          Tutup
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex min-h-10 items-center justify-center rounded-xl bg-primary-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? 'Menyimpan…' : 'Simpan Banner'}
        </button>
      </div>
    </form>
  );
}

export function BannerManagementModal({ isOpen, onClose }: BannerManagementModalProps) {
  const queryClient = useQueryClient();
  const { activeBanner } = useActiveBanner();
  const [notice, setNotice] = useState<string | null>(null);

  const bannersQuery = useQuery({
    queryKey: queryKeys.managementBanner(),
    queryFn: ({ signal }) => getManagementBanners(undefined, signal).then((res) => res.data),
    enabled: isOpen,
    staleTime: STALE_TIME.MODERATE,
  });

  const banners = bannersQuery.data ?? [];
  const targetBanner =
    banners.find((item) => item.status === 'Aktif') ?? activeBanner ?? banners[0] ?? null;

  async function handleSaved(message: string, savedBanner: BannerHutRiItem | null) {
    setNotice(message);
    if (savedBanner) {
      queryClient.setQueryData(queryKeys.activeBanner, savedBanner);
    }
    broadcastBannerChanged();
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.activeBanner }),
      queryClient.invalidateQueries({ queryKey: ['management', 'banner'] }),
      queryClient.invalidateQueries({ queryKey: ['beranda'] }),
    ]);
  }

  function handleClose() {
    setNotice(null);
    onClose();
  }

  return (
    <Modal isOpen={isOpen} onClose={handleClose} ariaLabel="Kelola banner beranda">
      <div className="flex flex-col">
        <div className="flex items-start justify-between gap-4 border-b border-neutral-100 px-6 py-5">
          <div>
            <p className="text-xs font-semibold tracking-wide text-primary-600 uppercase">Khusus Admin</p>
            <h2 className="mt-0.5 text-xl font-semibold text-neutral-900">Kelola Banner Beranda</h2>
            <p className="mt-1 text-sm text-neutral-500">
              Ubah judul dan tagline yang tampil pada banner utama di halaman Beranda.
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup"
            onClick={handleClose}
            className="rounded-lg p-2 text-neutral-400 transition-colors hover:bg-neutral-50 hover:text-neutral-700"
          >
            <Icon name="close" className="size-5" />
          </button>
        </div>

        <div className="px-6 py-5">
          {bannersQuery.isLoading ? (
            <div className="space-y-4">
              <div className="h-32 animate-pulse rounded-2xl bg-neutral-100" />
              <div className="h-11 animate-pulse rounded-xl bg-neutral-100" />
              <div className="h-20 animate-pulse rounded-xl bg-neutral-100" />
            </div>
          ) : bannersQuery.isError ? (
            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-6 text-center">
              <p className="text-sm font-medium text-neutral-700">
                {bannersQuery.error instanceof Error
                  ? bannersQuery.error.message
                  : 'Data banner gagal dimuat.'}
              </p>
              <button
                type="button"
                onClick={() => void bannersQuery.refetch()}
                className="mt-3 rounded-lg bg-primary-600 px-4 py-2 text-xs font-semibold text-white hover:bg-primary-700"
              >
                Coba Lagi
              </button>
            </div>
          ) : (
            <BannerForm
              key={targetBanner ? `${targetBanner.id_banner}-${targetBanner.updated_at ?? targetBanner.judul}` : 'new'}
              targetBanner={targetBanner}
              onClose={handleClose}
              onSaved={(message, savedBanner) => void handleSaved(message, savedBanner)}
              notice={notice}
            />
          )}
        </div>
      </div>
    </Modal>
  );
}

