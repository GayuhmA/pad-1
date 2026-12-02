"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import { PageSkeleton } from "@/components/skeletons/PageSkeleton";
import { ApiRequestError } from "@/lib/api/client";
import { batalkanPendaftaran, getRiwayatPendaftaran } from "@/lib/api/pendaftaran";
import { formatTanggalIndonesia, formatWaktu } from "@/lib/lomba-date";
import { getManagementRole } from "@/lib/management-role";
import { STALE_TIME } from "@/lib/query-client";
import { queryKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/stores/auth-store";
import type { RiwayatJadwalLomba, RiwayatPendaftaran } from "@/types/pendaftaran";

function normalize(value: string): string {
  return value.toLocaleLowerCase("id-ID").trim();
}

function primarySchedule(item: RiwayatPendaftaran): RiwayatJadwalLomba | undefined {
  return [...item.lomba.jadwal].sort((left, right) => {
    const leftKey = `${left.tanggal} ${left.waktu_mulai ?? ""}`;
    const rightKey = `${right.tanggal} ${right.waktu_mulai ?? ""}`;
    return leftKey.localeCompare(rightKey);
  })[0];
}

function formatRegistrationDate(value: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(value)).replace(" pukul ", ", ") + " WIB";
}

function scheduleTime(schedule: RiwayatJadwalLomba): string | null {
  if (!schedule.waktu_mulai && !schedule.waktu_selesai) return null;
  return `${formatWaktu(schedule.waktu_mulai)}–${formatWaktu(schedule.waktu_selesai)} WIB`;
}

function displayStatus(item: RiwayatPendaftaran): string {
  const status = normalize(item.status);
  if (status === "menunggu") return "Menunggu";
  if (status === "dibatalkan") return "Dibatalkan";
  if (status === "berhasil") return "Berhasil";
  return item.status;
}

function statusBadge(status: string): {
  color: "primary" | "secondary" | "neutral" | "success";
  className?: string;
} {
  const value = normalize(status);
  if (value === "berhasil") {
    return { color: "success" };
  }
  if (value === "menunggu") {
    return { color: "secondary" };
  }
  if (value === "dibatalkan") {
    return { color: "primary", className: "bg-[#E53935] text-white" };
  }
  return { color: "neutral" };
}

export default function PendaftaranPage() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const managementRole = getManagementRole(user?.role);
  const isManagementUser = managementRole !== null;
  const [activeStatus, setActiveStatus] = useState("Semua");
  const [searchQuery, setSearchQuery] = useState("");
  const [cancelTarget, setCancelTarget] = useState<RiwayatPendaftaran | null>(null);
  const [teamTarget, setTeamTarget] = useState<RiwayatPendaftaran | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const pendaftaranQuery = useQuery({
    queryKey: queryKeys.pendaftaran(user?.id),
    queryFn: ({ signal }) => getRiwayatPendaftaran(signal).then((response) => response.data),
    enabled: !isManagementUser,
    staleTime: STALE_TIME.DYNAMIC,
  });

  const items = useMemo(() => pendaftaranQuery.data ?? [], [pendaftaranQuery.data]);
  const isLoading = !isManagementUser && pendaftaranQuery.isLoading;
  const loadError = pendaftaranQuery.error
    ? (pendaftaranQuery.error instanceof Error ? pendaftaranQuery.error.message : "Riwayat pendaftaran gagal dimuat.")
    : null;

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(null), 5_000);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  async function handleCancellation() {
    if (!cancelTarget || isCancelling) return;
    const target = cancelTarget;
    setIsCancelling(true);
    setCancelError(null);

    try {
      const response = await batalkanPendaftaran(target.id_pendaftaran);
      queryClient.setQueryData<RiwayatPendaftaran[]>(
        queryKeys.pendaftaran(user?.id),
        (current) => (current ?? []).map((item) => item.id_pendaftaran === target.id_pendaftaran
          ? { ...item, status: "Dibatalkan" }
          : item),
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.pendaftaran(user?.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.lomba(user?.id) });
      window.dispatchEvent(new Event("pad-registration-changed"));

      setCancelTarget(null);
      setNotice(response.message || `Pendaftaran ${target.lomba.nama_lomba} berhasil dibatalkan.`);
    } catch (error) {
      setCancelError(error instanceof ApiRequestError
        ? error.message
        : "Pembatalan pendaftaran gagal diproses. Silakan coba lagi.");
    } finally {
      setIsCancelling(false);
    }
  }

  const statuses = useMemo(
    () => ["Semua", ...new Set(items.map(displayStatus))],
    [items],
  );

  const filteredItems = useMemo(() => {
    const query = normalize(searchQuery);
    return items.filter((item) => {
      if (activeStatus !== "Semua" && displayStatus(item) !== activeStatus) return false;
      if (!query) return true;

      const searchable = [
        item.lomba.nama_lomba,
        displayStatus(item),
        item.catatan ?? "",
        item.info_tim?.nama_tim ?? item.nama_tim ?? "",
        item.status_tim ?? item.info_tim?.status_tim ?? "",
        item.lomba.kategori?.nama_kategori ?? "",
        item.lomba.jenis_pendaftaran,
        ...item.lomba.jadwal.map((schedule) => schedule.lokasi ?? ""),
      ];
      return searchable.some((value) => normalize(value).includes(query));
    });
  }, [activeStatus, items, searchQuery]);

  if (!isManagementUser && isLoading && !loadError && items.length === 0) {
    return <PageSkeleton variant="pendaftaran" />;
  }

  return (
    <div className="min-h-screen bg-linear-to-b from-primary-100 via-primary-100 to-primary-100/10">
      <div className="mx-auto flex w-full max-w-360 flex-col gap-8 px-5 py-10 md:px-15">
        <header>
          <h1 className="text-h4 font-bold text-neutral-900 md:text-h2">Pendaftaran Saya</h1>
          <p className="mt-2 text-body-1 text-neutral-600">
            Pantau seluruh lomba yang sudah Anda ikuti.
          </p>
        </header>

        {notice && (
          <div
            role="status"
            className="fixed right-5 top-32 z-[60] flex w-[calc(100%-2.5rem)] max-w-sm items-start justify-between gap-3 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-body-3 text-green-800 shadow-lg animate-[modal-in_0.2s_ease-out] md:right-8"
          >
            <span className="font-semibold">{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Tutup pemberitahuan"
              className="shrink-0 text-lg font-bold leading-none text-green-700/70 hover:text-green-900"
            >
              ×
            </button>
          </div>
        )}

        {isManagementUser ? (
          <section className="rounded-2xl bg-white p-8 text-center shadow-sm md:p-10">
            <h2 className="text-h6 font-bold text-neutral-900">Halaman Pendaftaran Khusus Warga</h2>
            <p className="mt-2 text-body-2 text-neutral-600">
              Akun {managementRole === "admin" ? "Admin" : "Panitia"} tidak dapat mendaftar lomba. Silakan kelola pendaftaran peserta melalui dashboard manajemen.
            </p>
            <Link
              href="/dashboard/pendaftaran"
              className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl bg-primary-600 px-6 text-body-2 font-bold text-white shadow-sm transition-colors hover:bg-primary-700"
            >
              Kelola Pendaftaran Peserta
            </Link>
          </section>
        ) : loadError ? (
          <section role="alert" className="rounded-2xl bg-white p-8 text-center shadow-sm">
            <h2 className="text-h6 font-bold text-neutral-900">Riwayat pendaftaran belum dapat dimuat</h2>
            <p className="mt-2 text-body-2 text-neutral-600">{loadError}</p>
            <Button className="mt-5" onClick={() => void pendaftaranQuery.refetch()}>
              Coba Lagi
            </Button>
          </section>
        ) : (
          <>
            <section aria-label="Pencarian dan filter pendaftaran" className="flex flex-col gap-4">
              <label className="relative w-full">
                <span className="sr-only">Cari riwayat pendaftaran</span>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Cari nama lomba, lokasi, kategori, atau status"
                  className="h-14 w-full rounded-2xl bg-white/90 pl-6 pr-14 text-body-2 font-medium text-neutral-800 shadow-xs outline-none transition-all placeholder:text-neutral-400 focus:bg-white focus:ring-2 focus:ring-primary-500"
                />
                <Image
                  src="/icons/search.svg"
                  alt=""
                  width={22}
                  height={22}
                  className="pointer-events-none absolute right-5 top-1/2 -translate-y-1/2 opacity-50"
                />
              </label>

              <div className="flex items-center gap-3 overflow-x-auto pb-1" aria-label="Filter status pendaftaran">
                {statuses.map((status) => (
                  <button
                    type="button"
                    key={status}
                    aria-pressed={activeStatus === status}
                    onClick={() => setActiveStatus(status)}
                    className={`whitespace-nowrap rounded-xl px-7 py-2 text-body-2 font-bold shadow-2xs transition-all ${
                      activeStatus === status
                        ? "bg-primary-600 text-white shadow-sm"
                        : "bg-white text-neutral-500 hover:bg-neutral-50 hover:text-neutral-700"
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </section>

            <section aria-label="Riwayat pendaftaran" className="flex flex-col gap-5">
              {filteredItems.length === 0 ? (
                <div className="rounded-2xl bg-white p-12 text-center shadow-xs">
                  <h2 className="text-h6 font-bold text-neutral-900">
                    {items.length === 0 ? "Belum ada pendaftaran" : "Pendaftaran tidak ditemukan"}
                  </h2>
                  <p className="mt-2 text-body-2 text-neutral-500">
                    {items.length === 0
                      ? "Lomba yang Anda daftarkan akan muncul di halaman ini."
                      : "Coba ubah kata pencarian atau filter status."}
                  </p>
                </div>
              ) : (
                filteredItems.map((item) => {
                  const schedule = primarySchedule(item);
                  const time = schedule ? scheduleTime(schedule) : null;
                  const shownStatus = displayStatus(item);
                  const badge = statusBadge(shownStatus);
                  const canShowCancellation = normalize(item.status) === "menunggu";
                  const isCancelled = normalize(item.status) === "dibatalkan";
                  const effectiveTeamStatus = item.status_tim ?? item.info_tim?.status_tim ?? null;
                  const isWaitingTeamFormation =
                    !isCancelled &&
                    normalize(effectiveTeamStatus ?? "") === "menunggu pembentukan tim";
                  const hasTeamId =
                    item.info_tim?.id_tim !== null && item.info_tim?.id_tim !== undefined;
                  const canShowViewTeam = !isCancelled && !isWaitingTeamFormation && hasTeamId;
                  const teamName =
                    item.info_tim?.nama_tim ??
                    item.nama_tim ??
                    (hasTeamId ? `Tim #${item.info_tim!.id_tim}` : null);
                  const teamMembers = item.info_tim?.anggota_tim ?? [];
                  return (
                    <article key={item.id_pendaftaran} className="rounded-2xl bg-white p-6 shadow-xs md:p-8">
                      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-start">
                        <div className="flex min-w-0 flex-col gap-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="solid" color={badge.color} className={badge.className}>
                              {shownStatus}
                            </Badge>
                            {item.lomba.kategori && (
                              <Badge variant="soft" color="neutral">{item.lomba.kategori.nama_kategori}</Badge>
                            )}
                          </div>
                          <h2 className="text-2xl font-bold leading-tight text-primary-600 md:text-[32px]">
                            {item.lomba.nama_lomba}
                          </h2>
                        </div>

                        <div className="flex shrink-0 flex-col gap-1.5 text-sm font-semibold text-neutral-800 sm:items-end md:text-body-3">
                          <span>{schedule ? formatTanggalIndonesia(schedule.tanggal) : "Jadwal belum tersedia"}</span>
                          {time && <span className="text-neutral-600">{time}</span>}
                          <div className="flex items-center gap-1.5 font-bold text-neutral-900">
                            <Image src="/icons/location.svg" alt="" width={18} height={18} />
                            <span>{schedule?.lokasi ?? "Lokasi belum tersedia"}</span>
                          </div>
                          {item.lomba.jadwal.length > 1 && (
                            <span className="text-body-4 text-neutral-500">+{item.lomba.jadwal.length - 1} jadwal lainnya</span>
                          )}
                        </div>
                      </div>

                      <div className="mt-5 flex flex-col gap-4 border-t border-neutral-200 pt-4 md:flex-row md:items-center md:justify-between">
                        <span className="text-body-3 font-medium text-neutral-500">
                          Terdaftar {formatRegistrationDate(item.tanggal_daftar)}
                        </span>

                        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                          {isWaitingTeamFormation && (
                            <div className="inline-flex items-center gap-2 rounded-xl border border-secondary-300 bg-secondary-100 px-4 py-2.5 text-body-3 font-semibold text-secondary-700">
                              <span className="h-2 w-2 rounded-full bg-secondary-500" aria-hidden="true" />
                              <span>{effectiveTeamStatus}</span>
                            </div>
                          )}

                          {canShowViewTeam && (
                            <>
                              <div className="rounded-xl bg-green-50 px-4 py-2.5 text-body-3 text-green-800">
                                <span>
                                  Tim: <strong>{teamName}</strong>
                                  {teamMembers.length > 0 ? ` · ${teamMembers.length} anggota` : ""}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setTeamTarget(item)}
                                className="rounded-xl border-2 border-primary-600 bg-white px-5 py-2 text-body-3 font-bold text-primary-600 transition-colors hover:bg-primary-10"
                              >
                                Lihat Tim
                              </button>
                            </>
                          )}

                          {canShowCancellation && (
                            <button
                              type="button"
                              onClick={() => {
                                setCancelError(null);
                                setCancelTarget(item);
                              }}
                              className="rounded-xl bg-primary-600 px-5 py-2.5 text-body-3 font-bold text-white transition-colors hover:bg-primary-700"
                            >
                              Batalkan Pendaftaran
                            </button>
                          )}
                        </div>
                      </div>

                      {item.catatan && (
                        <div className="mt-4 rounded-xl bg-neutral-50 px-4 py-3 text-body-3 text-neutral-700">
                          <strong>Catatan:</strong> {item.catatan}
                        </div>
                      )}

                    </article>
                  );
                })
              )}
            </section>
          </>
        )}
      </div>

      <Modal
        isOpen={Boolean(teamTarget)}
        onClose={() => setTeamTarget(null)}
        ariaLabel="Detail tim"
      >
        {teamTarget && (
          <div className="flex w-full flex-col gap-6 p-6 md:p-8">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-body-3 font-bold uppercase tracking-wide text-primary-600">
                  Detail Tim
                </p>
                <h2 className="mt-1 text-h6 font-bold text-neutral-900 md:text-h4">
                  {teamTarget.info_tim?.nama_tim ??
                    teamTarget.nama_tim ??
                    (teamTarget.info_tim?.id_tim !== null && teamTarget.info_tim?.id_tim !== undefined
                      ? `Tim #${teamTarget.info_tim.id_tim}`
                      : "Tim")}
                </h2>
                <p className="mt-1 text-body-2 text-neutral-600">
                  {teamTarget.lomba.nama_lomba}
                </p>
              </div>
              {(teamTarget.info_tim?.status_tim ?? teamTarget.status_tim) && (
                <Badge variant="soft" color="success" className="shrink-0">
                  {teamTarget.info_tim?.status_tim ?? teamTarget.status_tim}
                </Badge>
              )}
            </div>

            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="text-body-2 font-bold text-neutral-900">
                  Daftar Anggota Tim
                </h3>
                <span className="text-body-3 font-semibold text-neutral-500">
                  {(teamTarget.info_tim?.anggota_tim ?? []).length} anggota
                </span>
              </div>

              {(teamTarget.info_tim?.anggota_tim ?? []).length === 0 ? (
                <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-6 text-center text-body-2 text-neutral-500">
                  Daftar anggota tim belum tersedia.
                </div>
              ) : (
                <ul className="divide-y divide-neutral-100 overflow-hidden rounded-2xl border border-neutral-200 bg-white">
                  {(teamTarget.info_tim?.anggota_tim ?? []).map((anggota, index) => {
                    const wilayah = [
                      anggota.rt ? `RT ${anggota.rt}` : null,
                      anggota.rw ? `RW ${anggota.rw}` : null,
                    ]
                      .filter(Boolean)
                      .join(" / ");
                    const subInfo = [wilayah, anggota.no_hp].filter(Boolean).join(" · ");

                    return (
                      <li
                        key={anggota.id_warga ?? `${anggota.nama}-${index}`}
                        className="flex items-center justify-between gap-3 px-4 py-3.5"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-100 text-body-3 font-bold text-primary-600">
                            {index + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-body-2 font-semibold text-neutral-900">
                              {anggota.nama}
                            </p>
                            {subInfo && (
                              <p className="truncate text-body-4 text-neutral-500">
                                {subInfo}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          {anggota.peran && (
                            <Badge variant="soft" color="primary">
                              {anggota.peran}
                            </Badge>
                          )}
                          {anggota.status && (
                            <Badge variant="soft" color="neutral">
                              {anggota.status}
                            </Badge>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="flex justify-end">
              <Button variant="solid" color="primary" size="L" onClick={() => setTeamTarget(null)}>
                Tutup
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        isOpen={Boolean(cancelTarget)}
        onClose={() => {
          if (!isCancelling) {
            setCancelTarget(null);
            setCancelError(null);
          }
        }}
        ariaLabel="Konfirmasi pembatalan pendaftaran"
      >
        {cancelTarget && (
          <div className="flex w-full flex-col gap-6 p-6 md:p-8">
            <div>
              <p className="text-body-3 font-bold uppercase tracking-wide text-primary-600">Konfirmasi Pembatalan</p>
              <h2 className="mt-1 text-h6 font-bold text-neutral-900 md:text-h4">
                {cancelTarget.lomba.nama_lomba}
              </h2>
              <p className="mt-2 text-body-2 text-neutral-600">
                Pendaftaran yang dibatalkan mungkin tidak dapat dipulihkan. Apakah Anda yakin ingin melanjutkan?
              </p>
            </div>

            {cancelError && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-body-2 font-semibold text-error-200">
                {cancelError}
              </div>
            )}

            <div className="flex flex-col-reverse justify-end gap-3 sm:flex-row">
              <Button
                variant="ghost"
                color="neutral"
                size="L"
                disabled={isCancelling}
                onClick={() => {
                  setCancelTarget(null);
                  setCancelError(null);
                }}
              >
                Kembali
              </Button>
              <Button size="L" disabled={isCancelling} onClick={() => void handleCancellation()}>
                {isCancelling ? "Membatalkan…" : "Ya, Batalkan"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
