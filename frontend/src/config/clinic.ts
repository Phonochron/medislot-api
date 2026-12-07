// Public, synthetic content for a single-location portfolio demo.
// This is not clinic data supplied by the API or a real care provider.
export const clinicDetails = {
  name: 'Klinik MediSlot — Demo',
  address: 'Gedung Klinik Demo, lantai 1',
  serviceLocation: 'Ruang konsultasi A',
  hours: 'Senin–Sabtu, 08.00–18.00 WIB (contoh)',
  contact: 'klinik@example.invalid',
  arrivalInstructions: [
    'Untuk contoh alur kedatangan, hadir 15 menit sebelum waktu konsultasi.',
    'Siapkan nomor referensi janji temu untuk pendaftaran di resepsionis.',
    'Jika jadwal berubah, periksa tanggal dan waktu terbaru pada detail janji temu.',
  ],
} as const;
