import { NextRequest } from 'next/server';
import { sessionResponse } from '@/lib/server/auth';
import { backendDeleteAdminBanner, backendUpdateAdminBanner } from '@/lib/server/banner';
import {
  buildValidatedBannerFormData,
  handleBannerRouteError,
  parseBannerId,
  requireBannerSession,
} from '@/lib/server/banner-route-helpers';

export const runtime = 'nodejs';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const token = requireBannerSession(request, true);
    const { id } = await params;
    const idBanner = parseBannerId(id);
    const formData = await buildValidatedBannerFormData(request, 'update');
    return sessionResponse(await backendUpdateAdminBanner(token, idBanner, formData));
  } catch (error) {
    return handleBannerRouteError(error, 'Banner gagal diperbarui. Silakan coba lagi.');
  }
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  try {
    const token = requireBannerSession(request, true);
    const { id } = await params;
    const idBanner = parseBannerId(id);
    return sessionResponse(await backendDeleteAdminBanner(token, idBanner));
  } catch (error) {
    return handleBannerRouteError(error, 'Banner gagal dihapus. Silakan coba lagi.');
  }
}

