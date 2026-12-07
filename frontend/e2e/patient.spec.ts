import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const doctor = {
  id: 'doctor-demo',
  fullName: 'Dokter Demo',
  bio: 'Profil sintetis untuk pengujian.',
  speciality: { id: 'speciality-demo', name: 'Dokter Umum' },
};
const patient = {
  id: 'patient-demo',
  fullName: 'Pasien Demo',
  birthDate: null,
  phoneNumber: null,
};
const firstTime = Date.now() + 7 * 86400000;
const slots = [0, 3600000].map((offset, index) => ({
  id: `slot-${index}`,
  doctorId: doctor.id,
  startTime: new Date(firstTime + offset).toISOString(),
  endTime: new Date(firstTime + offset + 1800000).toISOString(),
  status: 'AVAILABLE',
}));
type RecordType = {
  id: string;
  status: string;
  startTime: string;
  endTime: string;
  reason: string | null;
  scheduleId: string;
  schedule: { doctor: typeof doctor };
  patient: typeof patient;
};
type FixtureOptions = {
  conflict?: boolean;
  expiry?: number;
  role?: string;
  failFirstLogin?: boolean;
  initialAppointments?: RecordType[];
  availableSlots?: typeof slots;
};

async function apiFixture(
  page: Page,
  {
    conflict = false,
    expiry = 900,
    role = 'PATIENT',
    failFirstLogin = false,
    initialAppointments = [],
    availableSlots = slots,
  }: FixtureOptions = {},
) {
  const profile = { ...patient };
  let appointment: RecordType | null = null;
  let occupied = false;
  let loginCalls = 0;
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace('/api/v1', '');
    const method = req.method();
    const body = req.postDataJSON() as Record<string, string> | null;
    let status = 200;
    let data: unknown;
    let meta: unknown;
    if (path === '/auth/login' && failFirstLogin && loginCalls++ === 0) {
      await route.fulfill({
        status: 503,
        json: { success: false, code: 'DATABASE_UNAVAILABLE' },
      });
      return;
    }
    if (path === '/auth/login')
      data = {
        accessToken: 'synthetic-token',
        expiresIn: expiry,
        user: {
          id: 'user-demo',
          email: 'patient@example.invalid',
          role,
          isActive: true,
          patient: profile,
        },
      };
    else if (path === '/auth/register') {
      status = 201;
      data = { id: 'user-demo' };
    } else if (path === '/specialities') {
      data = [doctor.speciality];
      meta = { page: 1, limit: 100, total: 1, totalPages: 1 };
    } else if (path === '/doctors') {
      data = url.searchParams.get('name') === 'Tidak ditemukan' ? [] : [doctor];
      meta = {
        page: 1,
        limit: 9,
        total: Array.isArray(data) ? data.length : 0,
        totalPages: 1,
      };
    } else if (path === `/doctors/${doctor.id}`) data = doctor;
    else if (path === `/doctors/${doctor.id}/schedules`) {
      const from = url.searchParams.get('from');
      const to = url.searchParams.get('to');
      data = availableSlots.filter(
        (slot) =>
          (slot.id !== appointment?.scheduleId ||
            appointment.status !== 'CONFIRMED') &&
          (!occupied || slot.id !== 'slot-0') &&
          (!from || Date.parse(slot.startTime) >= Date.parse(from)) &&
          (!to || Date.parse(slot.endTime) <= Date.parse(to)),
      );
      meta = {
        page: 1,
        limit: 20,
        total: Array.isArray(data) ? data.length : 0,
        totalPages: 1,
      };
    } else if (path === '/patients/me') {
      if (method === 'PATCH') Object.assign(profile, body);
      data = profile;
    } else if (path === '/appointments' && method === 'POST') {
      if (conflict && !occupied) {
        occupied = true;
        await route.fulfill({
          status: 409,
          json: { success: false, code: 'SLOT_UNAVAILABLE' },
        });
        return;
      }
      const slot = availableSlots.find((item) => item.id === body?.scheduleId)!;
      status = 201;
      appointment = {
        id: 'appointment-demo',
        status: 'CONFIRMED',
        startTime: slot.startTime,
        endTime: slot.endTime,
        reason: body?.reason || null,
        scheduleId: slot.id,
        schedule: { doctor },
        patient: profile,
      };
      data = appointment;
    } else if (path === '/appointments/me/next') {
      const records = [
        ...initialAppointments,
        ...(appointment ? [appointment] : []),
      ];
      data = {
        appointment:
          records
            .filter(
              (item) =>
                item.status === 'CONFIRMED' &&
                Date.parse(item.startTime) > Date.now(),
            )
            .sort((a, b) => a.startTime.localeCompare(b.startTime))[0] ?? null,
      };
    } else if (path === '/appointments/me') {
      const records = [
        ...initialAppointments,
        ...(appointment ? [appointment] : []),
      ].filter(
        (item) =>
          !url.searchParams.get('status') ||
          item.status === url.searchParams.get('status'),
      );
      const limit = Number(url.searchParams.get('limit')) || 10;
      const currentPage = Number(url.searchParams.get('page')) || 1;
      data = records.slice((currentPage - 1) * limit, currentPage * limit);
      meta = {
        page: currentPage,
        limit,
        total: records.length,
        totalPages: Math.ceil(records.length / limit),
      };
    } else if (path === '/appointments/appointment-demo')
      data =
        appointment ||
        initialAppointments.find((item) => item.id === 'appointment-demo');
    else if (path.endsWith('/reschedule')) {
      const slot = availableSlots.find((item) => item.id === body?.scheduleId)!;
      appointment = {
        ...appointment!,
        scheduleId: slot.id,
        startTime: slot.startTime,
        endTime: slot.endTime,
      };
      data = appointment;
    } else if (path.endsWith('/cancellation')) {
      appointment = { ...appointment!, status: 'CANCELLED' };
      data = appointment;
    } else {
      await route.fulfill({
        status: 404,
        json: { success: false, code: 'RESOURCE_NOT_FOUND' },
      });
      return;
    }
    await route.fulfill({
      status,
      json: {
        success: true,
        data,
        ...(meta ? { meta } : {}),
        message: 'Synthetic test',
      },
    });
  });
}
async function login(page: Page) {
  await page.goto('/login');
  await page
    .getByLabel('Email', { exact: true })
    .fill('patient@example.invalid');
  await page
    .getByLabel('Kata sandi', { exact: true })
    .fill('synthetic-password-long');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Beranda', exact: true }),
  ).toBeVisible();
}
async function chooseDoctor(page: Page) {
  await page
    .getByRole('link', { name: 'Cari dokter', exact: true })
    .first()
    .click();
  await page.getByRole('link', { name: 'Lihat jadwal' }).click();
  await expect(
    page.getByRole('heading', { name: 'Pilih waktu konsultasi' }),
  ).toBeVisible();
}
async function reviewBooking(page: Page) {
  await page.getByRole('radio').first().check();
  await page.getByLabel('Alasan konsultasi').fill('Alasan sintetis');
  await page.getByRole('button', { name: 'Lanjut ke konfirmasi' }).click();
  await expect(
    page.getByRole('heading', { name: 'Periksa janji temu Anda' }),
  ).toBeVisible();
}

test('directory guidance remains usable on mobile with reduced motion', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await apiFixture(page);
  await page.goto('/');
  await expect(page.getByText('Mulai dalam tiga langkah')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Lihat jadwal' })).toBeVisible();
  await page.screenshot({
    path: 'test-results/directory-mobile.png',
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const duration = await page
    .locator('.page-transition')
    .evaluate((element) => getComputedStyle(element).animationDuration);
  expect(Number.parseFloat(duration)).toBeLessThan(0.01);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.screenshot({
    path: 'test-results/directory-desktop.png',
    fullPage: true,
  });
});

test('patient can review, book, reschedule, cancel, update profile and sign out', async ({
  page,
}) => {
  await apiFixture(page);
  await login(page);
  await expect(page.locator('.demo-notice')).toContainText(
    'Gunakan data sintetis',
  );
  await chooseDoctor(page);
  await reviewBooking(page);
  await page.getByRole('button', { name: 'Konfirmasi janji temu' }).click();
  await expect(
    page.getByRole('heading', { name: 'Janji temu berhasil dibuat' }),
  ).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Petunjuk kedatangan demo' }),
  ).toContainText('15 menit');
  await expect(page.locator('.appointment-detail')).toContainText(
    'Ruang konsultasi A',
  );
  await expect(page.locator('.reference')).toHaveText('appointment-demo');
  await page.screenshot({
    path: 'test-results/booking-confirmation-desktop.png',
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: 'test-results/booking-confirmation-mobile.png',
    fullPage: true,
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole('link', { name: 'Beranda', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Dokter Demo', exact: true }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Lihat detail', exact: true }).click();
  await page.getByRole('button', { name: 'Ubah jadwal', exact: true }).click();
  await page.getByRole('radio').first().check();
  await page.getByRole('button', { name: 'Periksa jadwal baru' }).click();
  await page.getByRole('button', { name: 'Konfirmasi perubahan' }).click();
  await expect(
    page.getByText('Jadwal appointment berhasil diubah.'),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Batalkan appointment', exact: true })
    .click();
  await page.getByLabel('Alasan pembatalan').fill('Alasan pembatalan sintetis');
  await page.getByRole('button', { name: 'Pertahankan appointment' }).click();
  await expect(page.getByText('Terkonfirmasi', { exact: true })).toBeVisible();
  await page
    .getByRole('button', { name: 'Batalkan appointment', exact: true })
    .click();
  await page.getByLabel('Alasan pembatalan').fill('Alasan sintetis');
  await page.getByRole('button', { name: 'Ya, batalkan appointment' }).click();
  await expect(
    page.getByText('Appointment berhasil dibatalkan.'),
  ).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Petunjuk kedatangan demo' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Ubah jadwal', exact: true }),
  ).toHaveCount(0);
  await page.getByRole('link', { name: 'Beranda', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Belum ada janji temu mendatang' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Profil saya', exact: true }).click();
  await page.getByLabel('Nama lengkap').fill('Pasien Diperbarui');
  await page.getByRole('button', { name: 'Simpan perubahan' }).click();
  await expect(page.getByText('Profil berhasil diperbarui.')).toBeVisible();
  expect(
    await page.evaluate(() => [localStorage.length, sessionStorage.length]),
  ).toEqual([0, 0]);
  await page.getByRole('button', { name: 'Keluar dari sesi' }).click();
  await expect(
    page.getByRole('heading', { name: 'Selamat datang kembali' }),
  ).toBeVisible();
});
test('occupied slot invalidates availability and asks for a new selection', async ({
  page,
}) => {
  await apiFixture(page, { conflict: true });
  await login(page);
  await chooseDoctor(page);
  await reviewBooking(page);
  await page.getByRole('button', { name: 'Konfirmasi janji temu' }).click();
  await expect(page.getByRole('alert')).toContainText('pilih jadwal lain');
  await expect(
    page.getByRole('button', { name: 'Lanjut ke konfirmasi' }),
  ).toBeDisabled();
  await expect(page.getByRole('radio')).toHaveCount(1);
});
test('expiry and reload require fresh login rather than retaining patient data', async ({
  page,
}) => {
  await apiFixture(page, { expiry: 2 });
  await login(page);
  await expect(
    page.getByRole('heading', { name: 'Selamat datang kembali' }),
  ).toBeVisible({ timeout: 10000 });
  await expect(page.getByRole('alert')).toContainText('Sesi Anda berakhir');
});
test('mobile navigation, empty search and registration are usable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await apiFixture(page);
  await page.goto('/');
  await page
    .getByRole('textbox', { name: 'Cari nama dokter' })
    .fill('Tidak ditemukan');
  await page.getByRole('button', { name: 'Cari dokter' }).click();
  await expect(
    page.getByRole('heading', { name: 'Belum ada dokter yang cocok' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Hapus filter' }).click();
  await expect(page.getByRole('link', { name: 'Lihat jadwal' })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.goto('/register');
  await page.getByLabel('Nama lengkap').fill('Pasien Demo');
  await page.getByLabel('Email', { exact: true }).fill('new@example.invalid');
  await page
    .getByLabel('Kata sandi', { exact: true })
    .fill('synthetic-password-long');
  await page
    .getByLabel('Konfirmasi kata sandi')
    .fill('synthetic-password-long');
  await page.getByRole('button', { name: 'Buat akun dan masuk' }).click();
  await expect(
    page.getByRole('heading', { name: 'Beranda', exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Selamat datang kembali' }),
  ).toBeVisible();
});
test('non-patient accounts cannot enter the patient portal', async ({
  page,
}) => {
  await apiFixture(page, { role: 'DOCTOR' });
  await page.goto('/login');
  await page
    .getByLabel('Email', { exact: true })
    .fill('doctor@example.invalid');
  await page
    .getByLabel('Kata sandi', { exact: true })
    .fill('synthetic-password-long');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('khusus pasien');
  await expect(
    page.getByRole('link', { name: 'Profil saya', exact: true }),
  ).toHaveCount(0);
});

test('registration remains recoverable if automatic login temporarily fails', async ({
  page,
}) => {
  await apiFixture(page, { failFirstLogin: true });
  let registrations = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.endsWith('/auth/register'))
      registrations++;
  });
  await page.goto('/register');
  await page.getByLabel('Nama lengkap').fill('Pasien Demo');
  await page.getByLabel('Email', { exact: true }).fill('new@example.invalid');
  await page
    .getByLabel('Kata sandi', { exact: true })
    .fill('synthetic-password-long');
  await page
    .getByLabel('Konfirmasi kata sandi')
    .fill('synthetic-password-long');
  await page.getByRole('button', { name: 'Buat akun dan masuk' }).click();
  await expect(page.getByRole('alert')).toContainText('Akun berhasil dibuat');
  await page.getByRole('button', { name: 'Buat akun dan masuk' }).click();
  await expect(
    page.getByRole('heading', { name: 'Beranda', exact: true }),
  ).toBeVisible();
  expect(registrations).toBe(1);
});

test('home displays the nearest future appointment and opens its detail', async ({
  page,
}) => {
  const record = (id: string, days: number, fullName: string): RecordType => ({
    id,
    status: 'CONFIRMED',
    reason: null,
    scheduleId: slots[0]!.id,
    startTime: new Date(Date.now() + days * 86400000).toISOString(),
    endTime: new Date(Date.now() + days * 86400000 + 1800000).toISOString(),
    schedule: { doctor: { ...doctor, fullName } },
    patient,
  });
  const initialAppointments = [
    ...Array.from({ length: 99 }, (_, index) =>
      record(`past-${index}`, -2, 'Dokter Riwayat'),
    ),
    record('later', 14, 'Dokter Lebih Jauh'),
    record('appointment-demo', 7, 'Dokter Terdekat'),
  ];
  await apiFixture(page, { initialAppointments });
  await login(page);
  await expect(
    page.getByRole('heading', { name: 'Dokter Terdekat' }),
  ).toBeVisible();
  await expect(
    page.getByText('Dokter Lebih Jauh', { exact: true }),
  ).toHaveCount(0);
  await page.screenshot({
    path: 'test-results/home-desktop.png',
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: 'test-results/home-mobile.png',
    fullPage: true,
  });
  await page.getByRole('link', { name: 'Lihat detail', exact: true }).click();
  await expect(page).toHaveURL(/\/appointments\/appointment-demo$/);
  await expect(page.locator('.appointment-detail')).toContainText(
    'Dokter Terdekat',
  );
});

test('home empty state, navigation, mobile layout and reduced motion remain usable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await apiFixture(page);
  await page.goto('/home');
  await expect(page).toHaveURL(/\/login$/);
  await login(page);
  await expect(
    page.getByRole('heading', { name: 'Belum ada janji temu mendatang' }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const duration = await page
    .locator('.patient-home')
    .evaluate((element) => getComputedStyle(element).animationDuration);
  expect(Number.parseFloat(duration)).toBeLessThan(0.01);
  await page.screenshot({
    path: 'test-results/home-empty-mobile.png',
    fullPage: true,
  });
  await page.getByRole('link', { name: 'Semua janji temu' }).click();
  await expect(page).toHaveURL(/\/appointments$/);
  await page.getByRole('link', { name: 'Beranda', exact: true }).click();
  await page
    .getByRole('link', { name: 'Buat janji temu', exact: true })
    .click();
  await expect(
    page.getByRole('textbox', { name: 'Cari nama dokter' }),
  ).toBeVisible();
});

test('home shows request failure instead of an empty schedule and can recover', async ({
  page,
}) => {
  await apiFixture(page);
  let fail = true;
  await page.route('**/api/v1/appointments/me/next', (route) =>
    fail
      ? route.fulfill({
          status: 403,
          json: { success: false, code: 'FORBIDDEN' },
        })
      : route.fallback(),
  );
  await login(page);
  await expect(page.getByRole('alert')).toContainText('tidak memiliki akses');
  await expect(
    page.getByRole('heading', { name: 'Belum ada janji temu mendatang' }),
  ).toHaveCount(0);
  fail = false;
  await page.getByRole('button', { name: 'Coba lagi', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Belum ada janji temu mendatang' }),
  ).toBeVisible();
});

test('clinic information is available before booking and clearly synthetic', async ({
  page,
}) => {
  await apiFixture(page);
  await page.goto('/clinic');
  await expect(
    page.getByRole('heading', { name: 'Klinik MediSlot — Demo', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Gedung Klinik Demo, lantai 1', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Ruang konsultasi A', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Senin–Sabtu, 08.00–18.00 WIB (contoh)', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Alamat contoh; tidak menerima pesan.'),
  ).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Petunjuk kedatangan demo' }),
  ).toContainText('15 menit');
  await expect(page.locator('a[href^="mailto:"], a[href^="tel:"]')).toHaveCount(
    0,
  );
  await page.screenshot({
    path: 'test-results/clinic-desktop.png',
    fullPage: true,
  });
  await page.setViewportSize({ width: 320, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: 'test-results/clinic-mobile.png',
    fullPage: true,
  });
  await page
    .getByRole('link', { name: 'Cari dokter dan jadwal', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Cari dokter', exact: true }),
  ).toBeVisible();
});

test('date groups, keyboard selection and date reset lead to a complete booking review', async ({
  page,
}) => {
  const day = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const nextDay = new Date(Date.parse(`${day}T00:00:00Z`) + 86400000)
    .toISOString()
    .slice(0, 10);
  const availableSlots = [
    {
      ...slots[0]!,
      startTime: `${day}T09:00:00+07:00`,
      endTime: `${day}T09:30:00+07:00`,
    },
    {
      ...slots[1]!,
      startTime: `${day}T10:00:00+07:00`,
      endTime: `${day}T10:30:00+07:00`,
    },
    {
      ...slots[0]!,
      id: 'slot-next-day',
      startTime: `${nextDay}T09:00:00+07:00`,
      endTime: `${nextDay}T09:30:00+07:00`,
    },
  ];
  await apiFixture(page, { availableSlots });
  await login(page);
  await chooseDoctor(page);
  await expect(page.getByRole('group')).toHaveCount(2);
  await page.getByRole('radio').first().check();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio').nth(1)).toBeChecked();
  await expect(page.locator('.selection-note')).toContainText(
    '10:00–10:30 WIB',
  );
  await page.screenshot({
    path: 'test-results/schedules-desktop.png',
    fullPage: true,
  });
  await page
    .getByLabel('Filter tanggal konsultasi', { exact: true })
    .fill(nextDay);
  await expect(page.getByRole('radio')).toHaveCount(1);
  await expect(
    page.getByRole('button', { name: 'Lanjut ke konfirmasi' }),
  ).toBeDisabled();
  await page.getByRole('radio').check();
  await page
    .getByRole('button', { name: 'Lihat semua tanggal', exact: true })
    .click();
  await expect(page.getByRole('radio')).toHaveCount(3);
  await expect(
    page.getByRole('button', { name: 'Lanjut ke konfirmasi' }),
  ).toBeDisabled();
  await page.getByRole('radio').last().check();
  await page
    .getByLabel('Alasan konsultasi')
    .fill('Alasan sintetis pilihan jadwal');
  await page.getByRole('button', { name: 'Lanjut ke konfirmasi' }).click();
  await expect(page.locator('.summary-list')).toContainText('09:00–09:30 WIB');
  await expect(page.locator('.summary-list')).toContainText(
    'Ruang konsultasi A',
  );
  await expect(page.locator('.summary-list')).toContainText(
    'Alasan sintetis pilihan jadwal',
  );
  await page.screenshot({
    path: 'test-results/review-desktop.png',
    fullPage: true,
  });
  await page.getByRole('button', { name: 'Ubah pilihan' }).click();
  await expect(page.getByRole('radio').last()).toBeChecked();
  await expect(page.getByLabel('Alasan konsultasi')).toHaveValue(
    'Alasan sintetis pilihan jadwal',
  );
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: 'test-results/schedules-mobile.png',
    fullPage: true,
  });
});
