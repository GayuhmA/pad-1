import { NextRequest } from 'next/server';
import { sessionResponse } from '@/lib/server/auth';
import { backendActivateAdminBanner } from '@/lib/server/banner';
import {
  handleBannerRouteError,
  parseBannerId,
  requireBannerSession,
} from '@/lib/server/banner-route-helpers';

export const runtime = 'nodejs';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const token = requireBannerSession(request, true);
    const { id } = await params;
    const idBanner = parseBannerId(id);
    return sessionResponse(await backendActivateAdminBanner(token, idBanner));
  } catch (error) {
    return handleBannerRouteError(error, 'Banner gagal diaktifkan. Silakan coba lagi.');
  }
}

