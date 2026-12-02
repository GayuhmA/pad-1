export type BannerStatus = 'Aktif' | 'Nonaktif';

export interface BannerHutRiItem {
  id_banner: number;
  id_periode: number | null;
  id_logo: number | null;
  tahun: number;
  judul: string;
  deskripsi: string | null;
  tanggal_pelaksanaan: string;
  gambar: string | null;
  status: BannerStatus;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface ActiveBannerResponse {
  success: true;
  message: string;
  data: BannerHutRiItem | null;
}

export interface BannerListResponse {
  success: true;
  message: string;
  data: BannerHutRiItem[];
}

export interface BannerMutationResponse {
  success: true;
  message: string;
  data: BannerHutRiItem | null;
}

