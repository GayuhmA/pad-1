"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import { PageSkeleton } from "@/components/skeletons/PageSkeleton";
import { ApiRequestError } from "@/lib/api/client";
import { daftarLomba, getDaftarLomba } from "@/lib/api/lomba";
import { getRiwayatPendaftaran } from "@/lib/api/pendaftaran";
import { canRegisterCompetition, getManagementRole } from "@/lib/management-role";
import { STALE_TIME } from "@/lib/query-client";
import { queryKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/stores/auth-store";
import {
  buildAgendaDateTabs,
  formatTanggalIndonesia,
  formatWaktu,
  getScheduleTimingStatus,
  isValidIsoDate,
  jakartaToday,
} from "@/lib/lomba-date";
import type { JadwalLomba, Lomba } from "@/types/lomba";

const STATUS_OPTIONS = ["Semua", "Segera", "Selesai"] as const;
type StatusFilter = (typeof STATUS_OPTIONS)[number];

interface Notice {
  type: "success" | "error";
  message: string;
}

interface AgendaItem {
  lomba: Lomba;
  jadwal: JadwalLomba;
}

function normalize(value: string): string {
  return value.toLocaleLowerCase("id-ID").trim();
}

function categoryLabel(value: string): string {
  const compact = normalize(value).replace(/[\s-]+/g, "");
  if (compact === "dewasa") return "Dewasa";
  if (compact === "umum") return "Umum";
  if (compact === "anakanak") return "Anak-anak";
  return value.trim();
}

function getAge(birthDate: string | null, now: Date): number | null {
  if (!birthDate || !isValidIsoDate(birthDate)) return null;
  const [birthYear, birthMonth, birthDay] = birthDate.split("-").map(Number);
  const [year, month, day] = jakartaToday(now).split("-").map(Number);
  let age = year - birthYear;
  if (month < birthMonth || (month === birthMonth && day < birthDay)) age--;
  return age >= 0 ? age : null;
}

function isEligibleForCategory(category: string, age: number | null): boolean {
  if (category === "Umum") return true;
  if (age === null) return false;
  if (category === "Anak-anak") return age <= 10;
  if (category === "Dewasa") return age >= 11;
  return true;
}

function matchesStatus(lomba: Lomba, status: StatusFilter, now: Date): boolean {
  if (status === "Semua") return true;
  if (lomba.jadwal.length === 0) return false;
  const timingStatus = lomba.jadwal.some((item) => getScheduleTimingStatus(item, now) === "Segera")
    ? "Segera"
    : "Selesai";
  return timingStatus === status;
}

function primarySchedule(lomba: Lomba): JadwalLomba | undefined {
  return [...lomba.jadwal].sort((left, right) => {
    const leftKey = `${left.tanggal} ${left.waktu_mulai ?? ""}`;
    const rightKey = `${right.tanggal} ${right.waktu_mulai ?? ""}`;
    return leftKey.localeCompare(rightKey);
  })[0];
}

function scheduleTime(jadwal: JadwalLomba): string {
  return `${formatWaktu(jadwal.waktu_mulai)} - ${formatWaktu(jadwal.waktu_selesai)}`;
}

export default function LombaPage() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const birthDate = user?.tanggal_lahir ?? null;
  const isManagementUser = getManagementRole(user?.role) !== null;
  const allowRegistration = canRegisterCompetition(user?.role);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeStatus, setActiveStatus] = useState<StatusFilter>("Semua");
  const [activeCategory, setActiveCategory] = useState("Semua");
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedLomba, setSelectedLomba] = useState<Lomba | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const lombaQuery = useQuery({
    queryKey: queryKeys.lomba(user?.id),
    queryFn: async ({ signal }) => {
      const [response, history] = await Promise.all([
        getDaftarLomba(signal),
        isManagementUser
          ? Promise.resolve(null)
          : getRiwayatPendaftaran(signal).catch(() => null),
      ]);
      const activeLombaIds = history
        ? new Set(history.data
          .filter((item) => normalize(item.status) !== "dibatalkan")
          .map((item) => item.lomba.id_lomba))
        : null;
      return {
        lombaList: activeLombaIds
          ? response.data.map((item) => ({ ...item, sudah_mendaftar: activeLombaIds.has(item.id_lomba) }))
          : response.data,
        availableDates: response.tanggal_tersedia,
      };
    },
    staleTime: STALE_TIME.MODERATE,
  });

  const lombaList = useMemo(() => lombaQuery.data?.lombaList ?? [], [lombaQuery.data]);
  const availableDates = useMemo(() => lombaQuery.data?.availableDates ?? [], [lombaQuery.data]);
  const isLoading = lombaQuery.isLoading;
  const loadError = lombaQuery.error
    ? (lombaQuery.error instanceof Error ? lombaQuery.error.message : "Daftar lomba gagal dimuat.")
    : null;

  useEffect(() => {
    const refreshRegistrations = () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.lomba(user?.id) });
    };
    window.addEventListener("pad-registration-changed", refreshRegistrations);
    return () => window.removeEventListener("pad-registration-changed", refreshRegistrations);
  }, [queryClient, user?.id]);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(null), 5_000);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const dateTabs = useMemo(
    () => buildAgendaDateTabs(availableDates, jakartaToday(now)),
    [availableDates, now],
  );
  const effectiveDate = dateTabs.some((tab) => tab.date === selectedDate)
    ? selectedDate
    : dateTabs[0]?.date ?? null;

  const categories = useMemo(() => {
    const values = lombaList
      .map((item) => item.kategori?.nama_kategori)
      .filter((value): value is string => Boolean(value))
      .map(categoryLabel);
    const extraCategories = [...new Set(values)].filter(
      (value) => !["Dewasa", "Umum", "Anak-anak"].includes(value),
    );
    return ["Semua", "Dewasa", "Umum", "Anak-anak", ...extraCategories];
  }, [lombaList]);

  const query = normalize(searchQuery);
  const residentAge = getAge(birthDate, now);
  const matchesCommonFilters = useCallback((lomba: Lomba): boolean => {
    if (activeCategory !== "Semua" && (!lomba.kategori || categoryLabel(lomba.kategori.nama_kategori) !== activeCategory)) return false;
    if (!matchesStatus(lomba, activeStatus, now)) return false;
    if (!query) return true;
    const searchable = [
      lomba.nama_lomba,
      lomba.deskripsi ?? "",
      lomba.status,
      lomba.jenis_pendaftaran,
      lomba.kategori?.nama_kategori ?? "",
      ...lomba.jadwal.map((item) => item.lokasi ?? ""),
    ];
    return searchable.some((value) => normalize(value).includes(query));
  }, [activeCategory, activeStatus, now, query]);

  const filteredLomba = useMemo(
    () => lombaList.filter(matchesCommonFilters),
    [lombaList, matchesCommonFilters],
  );

  const agenda = useMemo<AgendaItem[]>(() => {
    if (!effectiveDate) return [];
    return lombaList
      .filter(matchesCommonFilters)
      .flatMap((lomba) => lomba.jadwal
        .filter((jadwal) => jadwal.tanggal === effectiveDate)
        .map((jadwal) => ({ lomba, jadwal })))
      .sort((left, right) => (left.jadwal.waktu_mulai ?? "").localeCompare(right.jadwal.waktu_mulai ?? ""));
  }, [lombaList, effectiveDate, matchesCommonFilters]);

  async function handleRegistration() {
    if (!selectedLomba || isSubmitting || !allowRegistration) return;
    const target = selectedLomba;
    setIsSubmitting(true);
    try {
      const response = await daftarLomba(target.id_lomba);
      queryClient.setQueryData<{ lombaList: Lomba[]; availableDates: string[] }>(
        queryKeys.lomba(user?.id),
        (current) => current ? {
          ...current,
          lombaList: current.lombaList.map((item) => item.id_lomba === target.id_lomba
            ? { ...item, sudah_mendaftar: true }
            : item),
        } : current,
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.lomba(user?.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.pendaftaran(user?.id) });
      setSelectedLomba(null);
      setNotice({ type: "success", message: response.message || `Pendaftaran ${target.nama_lomba} berhasil dikirim.` });
    } catch (error) {
      const message = error instanceof ApiRequestError
        ? error.message
        : "Pendaftaran gagal diproses. Silakan coba lagi.";
      setNotice({ type: "error", message });
    } finally {
      setIsSubmitting(false);
    }
  }

  const selectedSchedule = selectedLomba ? primarySchedule(selectedLomba) : undefined;

  if (isLoading && !loadError && lombaList.length === 0) {
    return <PageSkeleton variant="lomba" />;
  }

  return (
    <div className="min-h-screen bg-linear-to-b from-primary-100 via-primary-100 to-primary-100/10">
      <div className="mx-auto flex w-full max-w-360 flex-col gap-8 px-5 py-10 md:px-15">
        <header>
          <h1 className="text-h4 font-bold text-neutral-900 md:text-h2">Daftar Lomba</h1>
          <p className="mt-2 text-body-1 text-neutral-600">Pilih dan ikuti lomba yang tersedia</p>
        </header>

        {isManagementUser && (
          <div
            role="status"
            className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-body-2 font-medium text-amber-900 shadow-xs"
          >
            Anda masuk sebagai {getManagementRole(user?.role) === "admin" ? "Admin" : "Panitia"}. Pendaftaran lomba hanya diperuntukkan bagi akun Warga.
          </div>
        )}

        {notice && (
          <div
            role={notice.type === "error" ? "alert" : "status"}
            className={`flex items-start justify-between gap-4 rounded-xl border px-5 py-4 shadow-sm ${
              notice.type === "success"
                ? "border-green-200 bg-green-50 text-green-800"
                : "border-red-200 bg-red-50 text-error-200"
            }`}
          >
            <span className="font-semibold">{notice.message}</span>
            <button type="button" onClick={() => setNotice(null)} aria-label="Tutup pemberitahuan" className="font-bold">×</button>
          </div>
        )}

        <section aria-label="Pencarian dan filter lomba" className="flex w-full flex-col gap-4 rounded-2xl bg-white p-4 shadow-sm">
          <div className="flex flex-col gap-4 md:flex-row">
            <label className="relative flex-1">
              <span className="sr-only">Cari lomba</span>
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Cari nama lomba, lokasi, atau status"
                className="h-12 w-full rounded-xl bg-neutral-100 pl-5 pr-12 text-body-2 font-medium text-neutral-900 outline-none transition-all placeholder:text-neutral-400 focus:ring-2 focus:ring-primary-500"
              />
              <Image src="/icons/search.svg" alt="" width={22} height={22} className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 opacity-50" />
            </label>

            <div className="flex h-12 shrink-0 items-center gap-1 overflow-x-auto rounded-xl bg-neutral-100 p-1.5" aria-label="Filter status">
              {STATUS_OPTIONS.map((status) => (
                <button
                  type="button"
                  key={status}
                  aria-pressed={activeStatus === status}
                  onClick={() => setActiveStatus(status)}
                  className={`flex h-full items-center justify-center whitespace-nowrap rounded-lg px-6 text-body-2 font-bold transition-colors ${
                    activeStatus === status
                      ? "bg-primary-600 text-white shadow-sm"
                      : "text-neutral-600 hover:bg-neutral-200 hover:text-neutral-900"
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3 overflow-x-auto pb-1" aria-label="Filter kategori">
            {categories.map((category) => (
              <button
                type="button"
                key={category}
                aria-pressed={activeCategory === category}
                onClick={() => setActiveCategory(category)}
                className={`whitespace-nowrap rounded-xl px-7 py-2.5 text-body-2 font-bold transition-colors ${
                  activeCategory === category
                    ? "bg-primary-600 text-white shadow-sm"
                    : "bg-neutral-100 text-neutral-500 hover:bg-neutral-200 hover:text-neutral-700"
                }`}
              >
                {category}
              </button>
            ))}
          </div>
        </section>

        {loadError ? (
          <section role="alert" className="rounded-2xl bg-white p-8 text-center shadow-sm">
            <h2 className="text-h6 font-bold text-neutral-900">Daftar lomba belum dapat dimuat</h2>
            <p className="mt-2 text-body-2 text-neutral-600">{loadError}</p>
            <Button className="mt-5" onClick={() => void lombaQuery.refetch()}>Coba Lagi</Button>
          </section>
        ) : (
          <>
            <section className="mt-2 flex flex-col gap-6" aria-labelledby="agenda-title">
              <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                <h2 id="agenda-title" className="text-h6 font-bold text-neutral-900 md:text-h4">Jadwal dan Agenda Perlombaan</h2>
                <div className="flex items-center gap-1 overflow-x-auto rounded-xl bg-white p-1.5 shadow-sm" aria-label="Pilih tanggal agenda">
                  {dateTabs.map((tab) => (
                    <button
                      type="button"
                      key={tab.date}
                      aria-pressed={effectiveDate === tab.date}
                      onClick={() => setSelectedDate(tab.date)}
                      className={`whitespace-nowrap rounded-lg px-7 py-2.5 text-body-2 font-bold transition-colors ${
                        effectiveDate === tab.date
                          ? "bg-primary-600 text-white shadow-sm"
                          : "text-neutral-500 hover:bg-neutral-50 hover:text-neutral-900"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-4">
                {agenda.length > 0 ? (
                  agenda.map(({ lomba, jadwal }) => (
                    <article key={jadwal.id_jadwal} className="flex flex-col items-center gap-6 rounded-2xl bg-white p-4 shadow-sm md:flex-row md:p-6">
                      <div className="flex w-full shrink-0 items-center justify-center rounded-xl bg-primary-100 px-6 py-4 text-primary-600 md:w-auto">
                        <span className="whitespace-nowrap text-h6 font-bold">{scheduleTime(jadwal)}</span>
                      </div>
                      <div className="flex w-full flex-1 flex-col gap-2 text-center md:text-left">
                        <h3 className="text-h6 font-bold text-neutral-900 md:text-h4">{lomba.nama_lomba}</h3>
                        <div className="flex flex-wrap items-center justify-center gap-2 md:justify-start">
                          {lomba.kategori && <Badge variant="soft" color="secondary">{lomba.kategori.nama_kategori}</Badge>}
                          <Badge variant="solid" color={getScheduleTimingStatus(jadwal, now) === "Selesai" ? "neutral" : "primary"}>
                            {getScheduleTimingStatus(jadwal, now)}
                          </Badge>
                        </div>
                      </div>
                      <div className="flex w-full shrink-0 items-center justify-center gap-2 text-primary-600 md:w-auto md:justify-end">
                        <Image src="/icons/location.svg" alt="" width={20} height={20} />
                        <span className="text-body-2 font-bold">{jadwal.lokasi ?? "Lokasi belum tersedia"}</span>
                      </div>
                    </article>
                  ))
                ) : (
                  <div className="rounded-2xl bg-white p-8 text-center text-neutral-600 shadow-sm">
                    Tidak ada agenda yang cocok pada tanggal ini.
                  </div>
                )}
              </div>
            </section>

            <section className="mt-10 flex flex-col gap-6" aria-labelledby="competition-list-title">
              <h2 id="competition-list-title" className="text-h6 font-bold text-neutral-900 md:text-h4">Daftar dan Detail Lomba</h2>
              {filteredLomba.length > 0 ? (
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {filteredLomba.map((lomba) => {
                    const jadwal = primarySchedule(lomba);
                    const isOpen = normalize(lomba.status) === "dibuka";
                    const category = categoryLabel(lomba.kategori?.nama_kategori ?? "Umum");
                    const isAgeEligible = isEligibleForCategory(category, residentAge);
                    const canRegister = allowRegistration && isOpen && !lomba.sudah_mendaftar && isAgeEligible;
                    return (
                      <article
                        key={lomba.id_lomba}
                        className="flex h-full flex-col justify-between rounded-2xl border border-primary-100/80 bg-white p-6 shadow-xs transition-shadow hover:shadow-md"
                      >
                        <div>
                          <div className="mb-4 flex items-center justify-between gap-2">
                            <div className="flex flex-wrap gap-2">
                              {lomba.kategori && <Badge variant="soft" color="secondary">{lomba.kategori.nama_kategori}</Badge>}
                            </div>
                            <Badge variant="solid" color={isOpen ? "success" : "neutral"}>{lomba.status}</Badge>
                          </div>

                          <h3 className="text-h6 font-bold leading-snug text-primary-600 md:text-[26px]">
                            {lomba.nama_lomba}
                          </h3>
                          <div className="mt-2.5 flex items-center gap-2 text-body-3 font-semibold text-neutral-600">
                            <Image src="/icons/calendar-date.svg" alt="" width={16} height={16} className="shrink-0 opacity-80" />
                            <span>{jadwal ? formatTanggalIndonesia(jadwal.tanggal) : "Jadwal belum tersedia"}</span>
                          </div>
                        </div>

                        <div className="mt-6 flex flex-col gap-4">
                          <div className="flex flex-col gap-2.5 rounded-xl bg-primary-100/70 p-4">
                            <div className="flex items-center gap-3">
                              <Image src="/icons/groups.svg" alt="" width={18} height={18} className="shrink-0" />
                              <span className="min-w-0 truncate text-body-3 font-semibold text-primary-700">
                                {lomba.jenis_pendaftaran}
                                {lomba.jenis_pendaftaran === "Beregu" && lomba.batas_anggota_tim
                                  ? ` · Maks. ${lomba.batas_anggota_tim} anggota/regu`
                                  : ""}
                              </span>
                            </div>
                            <div className="flex items-center gap-3">
                              <Image src="/icons/location.svg" alt="" width={18} height={18} className="shrink-0" />
                              <span className="min-w-0 truncate text-body-3 font-semibold text-primary-700">
                                {jadwal?.lokasi ?? "Lokasi belum tersedia"}
                              </span>
                            </div>
                          </div>

                          <Button
                            variant="solid"
                            color={canRegister ? "primary" : "neutral"}
                            size="L"
                            className="w-full font-bold"
                            disabled={!canRegister}
                            onClick={() => {
                              if (allowRegistration) setSelectedLomba(lomba);
                            }}
                          >
                            {isManagementUser
                              ? "Khusus Warga"
                              : lomba.sudah_mendaftar
                                ? "Sudah Terdaftar"
                                : !isAgeEligible && isOpen
                                  ? "Tidak Sesuai Umur"
                                  : isOpen
                                    ? "Daftar Sekarang"
                                    : "Pendaftaran Ditutup"}
                          </Button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-2xl bg-white p-8 text-center text-neutral-600 shadow-sm">Lomba tidak ditemukan.</div>
              )}
            </section>
          </>
        )}
      </div>

      <Modal
        isOpen={Boolean(selectedLomba)}
        onClose={() => { if (!isSubmitting) setSelectedLomba(null); }}
        ariaLabel="Konfirmasi pendaftaran lomba"
      >
        {selectedLomba && (
          <div className="flex w-full flex-col gap-6 p-6 md:p-9">
            <div>
              <p className="text-body-3 font-bold uppercase tracking-wide text-primary-600">Konfirmasi Pendaftaran</p>
              <h2 className="mt-1 text-h6 font-bold text-neutral-900 md:text-h4">{selectedLomba.nama_lomba}</h2>
              <p className="mt-2 text-body-2 text-neutral-600">
                Pastikan lomba yang dipilih sudah benar sebelum mengirim pendaftaran.
              </p>
            </div>

            <div className="grid gap-3 rounded-2xl bg-neutral-50 p-5 sm:grid-cols-2">
              <div>
                <p className="text-body-4 font-semibold uppercase text-neutral-500">Jenis pendaftaran</p>
                <p className="mt-1 font-bold text-neutral-900">{selectedLomba.jenis_pendaftaran}</p>
              </div>
              <div>
                <p className="text-body-4 font-semibold uppercase text-neutral-500">Kategori</p>
                <p className="mt-1 font-bold text-neutral-900">{selectedLomba.kategori?.nama_kategori ?? "Umum"}</p>
              </div>
              <div>
                <p className="text-body-4 font-semibold uppercase text-neutral-500">Tanggal dan waktu</p>
                <p className="mt-1 font-bold text-neutral-900">
                  {selectedSchedule
                    ? `${formatTanggalIndonesia(selectedSchedule.tanggal)}, ${scheduleTime(selectedSchedule)}`
                    : "Jadwal belum tersedia"}
                </p>
              </div>
              <div>
                <p className="text-body-4 font-semibold uppercase text-neutral-500">Lokasi</p>
                <p className="mt-1 font-bold text-neutral-900">{selectedSchedule?.lokasi ?? "Lokasi belum tersedia"}</p>
              </div>
            </div>

            {selectedLomba.jenis_pendaftaran === "Beregu" && (
              <div className="rounded-xl border border-secondary-300 bg-secondary-100 p-4 text-body-2 text-neutral-800">
                <p className="font-bold">Regu dibentuk otomatis oleh sistem</p>
                <p className="mt-1">
                  Anda tidak perlu memasukkan anggota. Peserta akan diacak ke dalam regu
                  {selectedLomba.batas_anggota_tim ? ` dengan maksimal ${selectedLomba.batas_anggota_tim} anggota per regu` : ""}.
                </p>
              </div>
            )}

            <p className="text-body-2 text-neutral-600">
              Data peserta akan menggunakan identitas warga dari akun yang sedang masuk. Lanjutkan pendaftaran?
            </p>

            <div className="flex flex-col-reverse justify-end gap-3 sm:flex-row">
              <Button variant="ghost" color="neutral" size="L" disabled={isSubmitting} onClick={() => setSelectedLomba(null)}>
                Kembali
              </Button>
              <Button size="L" disabled={isSubmitting} onClick={() => void handleRegistration()}>
                {isSubmitting ? "Mengirim…" : "Ya, Daftar"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
