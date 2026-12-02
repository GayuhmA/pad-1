import { NextRequest } from 'next/server';
import { sessionResponse } from '@/lib/server/auth';
import { backendCreateAdminBanner, backendGetAdminBanners } from '@/lib/server/banner';
import {
  buildValidatedBannerFormData,
  handleBannerRouteError,
  requireBannerSession,
} from '@/lib/server/banner-route-helpers';
import type { BannerStatus } from '@/types/banner';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const token = requireBannerSession(request);
    const search = request.nextUrl.searchParams.get('search') ?? undefined;
    const statusParam = request.nextUrl.searchParams.get('status');
    const status: BannerStatus | undefined =
      statusParam === 'Aktif' || statusParam === 'Nonaktif' ? statusParam : undefined;
    return sessionResponse(await backendGetAdminBanners(token, { search, status }));
  } catch (error) {
    return handleBannerRouteError(error, 'Daftar banner gagal dimuat. Silakan coba lagi.');
  }
}

export async function POST(request: NextRequest) {
  try {
    const token = requireBannerSession(request, true);
    const formData = await buildValidatedBannerFormData(request, 'create');
    return sessionResponse(await backendCreateAdminBanner(token, formData), 201);
  } catch (error) {
    return handleBannerRouteError(error, 'Banner gagal ditambahkan. Silakan coba lagi.');
  }
}

