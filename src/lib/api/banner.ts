import { apiFormRequest, apiRequest } from '@/lib/api/client';
import type {
  ActiveBannerResponse,
  BannerListResponse,
  BannerMutationResponse,
  BannerStatus,
} from '@/types/banner';

export function getActiveBanner(signal?: AbortSignal) {
  return apiRequest<ActiveBannerResponse>('/api/banner-aktif', { signal });
}

export function getManagementBanners(
  options?: { search?: string; status?: BannerStatus },
  signal?: AbortSignal,
) {
  const params = new URLSearchParams();
  if (options?.search?.trim()) params.set('search', options.search.trim());
  if (options?.status) params.set('status', options.status);
  const query = params.toString() ? `?${params.toString()}` : '';
  return apiRequest<BannerListResponse>(`/api/dashboard/banner${query}`, { signal });
}

export function createManagementBanner(formData: FormData) {
  return apiFormRequest<BannerMutationResponse>('/api/dashboard/banner', formData, {
    method: 'POST',
  });
}

export function updateManagementBanner(idBanner: number, formData: FormData) {
  return apiFormRequest<BannerMutationResponse>(
    `/api/dashboard/banner/${encodeURIComponent(idBanner)}`,
    formData,
    { method: 'POST' },
  );
}

export function activateManagementBanner(idBanner: number) {
  return apiRequest<BannerMutationResponse>(
    `/api/dashboard/banner/${encodeURIComponent(idBanner)}/aktif`,
    { method: 'PATCH' },
  );
}

export function deleteManagementBanner(idBanner: number) {
  return apiRequest<BannerMutationResponse>(
    `/api/dashboard/banner/${encodeURIComponent(idBanner)}`,
    { method: 'DELETE' },
  );
}

