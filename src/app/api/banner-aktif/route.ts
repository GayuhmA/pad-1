import { sessionResponse } from '@/lib/server/auth';
import { backendGetActiveBanner } from '@/lib/server/banner';
import { handleBannerRouteError } from '@/lib/server/banner-route-helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return sessionResponse(await backendGetActiveBanner());
  } catch (error) {
    return handleBannerRouteError(error, 'Banner aktif gagal dimuat. Silakan coba lagi.');
  }
}

