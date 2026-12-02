const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'production';
process.env.API_URL = 'https://backend.example';
process.env.APP_ORIGIN = 'https://frontend.example';

const { NextRequest } = require('next/server');
const { GET: getActiveBanner } = require('../src/app/api/banner-aktif/route.ts');
const { GET: getAdminBanners, POST: createAdminBanner } = require('../src/app/api/dashboard/banner/route.ts');
const { POST: updateAdminBanner, DELETE: deleteAdminBanner } = require('../src/app/api/dashboard/banner/[id]/route.ts');
const { PATCH: activateAdminBanner } = require('../src/app/api/dashboard/banner/[id]/aktif/route.ts');
const { SESSION_COOKIE } = require('../src/lib/server/auth.ts');
const { splitBannerTitleHighlight } = require('../src/lib/hut-ri.ts');

const originalFetch = global.fetch;
afterEach(() => {
  global.fetch = originalFetch;
});

function getRequest(path, token = 'admin-token') {
  return new NextRequest(`https://frontend.example${path}`, {
    headers: token ? { Cookie: `${SESSION_COOKIE}=${token}` } : undefined,
  });
}

function formPostRequest(path, formData, { token = 'admin-token', origin = 'https://frontend.example' } = {}) {
  return new NextRequest(`https://frontend.example${path}`, {
    method: 'POST',
    headers: {
      origin,
      ...(token ? { Cookie: `${SESSION_COOKIE}=${token}` } : {}),
    },
    body: formData,
  });
}

function mutationRequest(path, method, { token = 'admin-token', origin = 'https://frontend.example' } = {}) {
  return new NextRequest(`https://frontend.example${path}`, {
    method,
    headers: {
      origin,
      ...(token ? { Cookie: `${SESSION_COOKIE}=${token}` } : {}),
    },
  });
}

test('GET /api/banner-aktif returns active banner or null publicly without auth', async () => {
  global.fetch = async (url) => {
    assert.equal(String(url), 'https://backend.example/api/banner-hut-ri/aktif');
    return Response.json({
      success: true,
      message: 'Banner HUT RI aktif berhasil diambil.',
      data: {
        id_banner: 1,
        tahun: 2026,
        judul: 'Semarak HUT RI ke-81',
        deskripsi: 'Nusantara Bersuka, Indonesia Berjaya',
        tanggal_pelaksanaan: '2026-08-17',
        gambar: null,
        status: 'Aktif',
      },
    });
  };

  const response = await getActiveBanner();
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.success, true);
  assert.equal(body.data.id_banner, 1);
  assert.equal(body.data.judul, 'Semarak HUT RI ke-81');
  assert.equal(body.data.deskripsi, 'Nusantara Bersuka, Indonesia Berjaya');
  assert.equal(body.data.tanggal_pelaksanaan, '2026-08-17');

  global.fetch = async () => Response.json({
    success: true,
    message: 'Belum ada banner HUT RI yang aktif.',
    data: null,
  });
  const emptyRes = await getActiveBanner();
  assert.equal(emptyRes.status, 200);
  const emptyBody = await emptyRes.json();
  assert.equal(emptyBody.data, null);
});

test('GET /api/dashboard/banner requires auth and forwards 403 for non-admin', async () => {
  const unauthRes = await getAdminBanners(getRequest('/api/dashboard/banner', ''));
  assert.equal(unauthRes.status, 401);

  global.fetch = async (url, init) => {
    assert.equal(String(url), 'https://backend.example/api/admin/banner-hut-ri?status=Aktif');
    assert.equal(init.headers.get('Authorization'), 'Bearer panitia-token');
    return Response.json(
      { success: false, message: 'Akses ditolak (Hanya Admin).' },
      { status: 403 },
    );
  };

  const forbiddenRes = await getAdminBanners(getRequest('/api/dashboard/banner?status=Aktif', 'panitia-token'));
  assert.equal(forbiddenRes.status, 403);
});

test('POST /api/dashboard/banner enforces same-origin, validates fields, and forwards multipart without requiring image', async () => {
  const form = new FormData();
  form.set('judul', 'Semarak HUT RI ke-81');
  form.set('deskripsi', 'Nusantara Bersuka, Indonesia Berjaya');
  form.set('tanggal_pelaksanaan', '2026-08-17');
  form.set('status', 'Aktif');

  const crossOriginRes = await createAdminBanner(
    formPostRequest('/api/dashboard/banner', form, { origin: 'https://evil.example' }),
  );
  assert.equal(crossOriginRes.status, 403);

  const invalidDateForm = new FormData();
  invalidDateForm.set('judul', 'Semarak HUT RI ke-81');
  invalidDateForm.set('tanggal_pelaksanaan', '17-08-2026');
  const invalidRes = await createAdminBanner(formPostRequest('/api/dashboard/banner', invalidDateForm));
  assert.equal(invalidRes.status, 422);

  let calledUrl = '';
  let calledMethod = '';
  global.fetch = async (url, init) => {
    calledUrl = String(url);
    calledMethod = init.method;
    assert.equal(init.headers.get('Authorization'), 'Bearer admin-token');
    assert.equal(init.body.get('judul'), 'Semarak HUT RI ke-81');
    assert.equal(init.body.get('tahun'), '2026');
    assert.equal(init.body.get('tanggal_pelaksanaan'), '2026-08-17');
    assert.equal(init.body.get('status'), 'Aktif');
    return Response.json(
      {
        success: true,
        message: 'Banner HUT RI berhasil ditambahkan.',
        data: {
          id_banner: 3,
          tahun: 2026,
          judul: 'Semarak HUT RI ke-81',
          deskripsi: 'Nusantara Bersuka, Indonesia Berjaya',
          tanggal_pelaksanaan: '2026-08-17',
          gambar: null,
          status: 'Aktif',
        },
      },
      { status: 201 },
    );
  };

  const okRes = await createAdminBanner(formPostRequest('/api/dashboard/banner', form));
  assert.equal(okRes.status, 201);
  assert.equal(calledUrl, 'https://backend.example/api/admin/banner-hut-ri');
  assert.equal(calledMethod, 'POST');
  const okBody = await okRes.json();
  assert.equal(okBody.data.id_banner, 3);
  assert.equal(okBody.data.gambar, null);
});

test('POST, PATCH /aktif, and DELETE /api/dashboard/banner/[id] validate id and forward mutations', async () => {
  const invalidIdRes = await updateAdminBanner(
    formPostRequest('/api/dashboard/banner/abc', new FormData()),
    { params: Promise.resolve({ id: 'abc' }) },
  );
  assert.equal(invalidIdRes.status, 400);

  const updateForm = new FormData();
  updateForm.set('judul', 'Semarak Kemerdekaan ke-81');
  updateForm.set('deskripsi', 'Bersatu Berdaulat');
  updateForm.set('tanggal_pelaksanaan', '2026-08-17');
  updateForm.set('tahun', '2026');
  updateForm.set('status', 'Aktif');

  global.fetch = async (url, init) => {
    assert.equal(String(url), 'https://backend.example/api/admin/banner-hut-ri/3');
    assert.equal(init.method, 'POST');
    return Response.json({
      success: true,
      message: 'Banner HUT RI berhasil diperbarui.',
      data: {
        id_banner: 3,
        tahun: 2026,
        judul: 'Semarak Kemerdekaan ke-81',
        deskripsi: 'Bersatu Berdaulat',
        tanggal_pelaksanaan: '2026-08-17',
        gambar: null,
        status: 'Aktif',
      },
    });
  };
  const updateRes = await updateAdminBanner(
    formPostRequest('/api/dashboard/banner/3', updateForm),
    { params: Promise.resolve({ id: '3' }) },
  );
  assert.equal(updateRes.status, 200);

  global.fetch = async (url, init) => {
    assert.equal(String(url), 'https://backend.example/api/admin/banner-hut-ri/3/aktif');
    assert.equal(init.method, 'PATCH');
    return Response.json({
      success: true,
      message: 'Banner HUT RI berhasil diaktifkan.',
      data: {
        id_banner: 3,
        tahun: 2026,
        judul: 'Semarak Kemerdekaan ke-81',
        deskripsi: 'Bersatu Berdaulat',
        tanggal_pelaksanaan: '2026-08-17',
        gambar: null,
        status: 'Aktif',
      },
    });
  };
  const activateRes = await activateAdminBanner(
    mutationRequest('/api/dashboard/banner/3/aktif', 'PATCH'),
    { params: Promise.resolve({ id: '3' }) },
  );
  assert.equal(activateRes.status, 200);

  global.fetch = async (url, init) => {
    assert.equal(String(url), 'https://backend.example/api/admin/banner-hut-ri/3');
    assert.equal(init.method, 'DELETE');
    return Response.json({ success: true, message: 'Banner HUT RI berhasil dihapus.' });
  };
  const deleteRes = await deleteAdminBanner(
    mutationRequest('/api/dashboard/banner/3', 'DELETE'),
    { params: Promise.resolve({ id: '3' }) },
  );
  assert.equal(deleteRes.status, 200);
});

test('splitBannerTitleHighlight highlights ke-<number> segment cleanly', () => {
  assert.deepEqual(splitBannerTitleHighlight('Semarak HUT RI ke-81'), {
    prefix: 'Semarak HUT RI ',
    highlight: 'ke-81',
    suffix: '',
  });
  assert.deepEqual(splitBannerTitleHighlight('Dirgahayu Indonesia'), {
    prefix: 'Dirgahayu Indonesia',
    highlight: null,
    suffix: '',
  });
});

