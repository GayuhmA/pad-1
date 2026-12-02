import type { JenisPendaftaran, KategoriLomba } from './lomba';

export interface RiwayatJadwalLomba {
  id_jadwal: number;
  tanggal: string;
  waktu_mulai: string | null;
  waktu_selesai: string | null;
  lokasi: string | null;
}

export interface RingkasanLombaPendaftaran {
  id_lomba: number;
  nama_lomba: string;
  jenis_pendaftaran: JenisPendaftaran;
  kategori: KategoriLomba | null;
  jadwal: RiwayatJadwalLomba[];
}

export interface AnggotaTim {
  id_warga: number | null;
  nama: string;
  no_hp: string | null;
  rt: string | null;
  rw: string | null;
  peran: string | null;
  status: string | null;
}

export interface InfoTim {
  id_tim: number | null;
  nama_tim: string | null;
  status_tim: string | null;
  anggota_tim: AnggotaTim[];
}

export interface RiwayatPendaftaran {
  id_pendaftaran: number;
  tanggal_daftar: string;
  status: string;
  catatan: string | null;
  id_tim: number | null;
  nama_tim: string | null;
  status_tim: string | null;
  jumlah_anggota: number;
  info_tim: InfoTim | null;
  lomba: RingkasanLombaPendaftaran;
}

export interface RiwayatPendaftaranResponse {
  success: true;
  message: string;
  data: RiwayatPendaftaran[];
}

export interface BatalkanPendaftaranResponse {
  success: true;
  message: string;
}
