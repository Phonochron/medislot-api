import { CheckCircle2 } from 'lucide-react';

export function BookingConfirmation() {
  return (
    <section className="booking-confirmation" aria-label="Konfirmasi booking">
      <div className="confirmation-heading" role="status">
        <CheckCircle2 size={25} aria-hidden="true" />
        <div>
          <h2>Janji temu berhasil dibuat</h2>
          <p>
            Jadwal Anda terkonfirmasi. Periksa ringkasan dan petunjuk kedatangan
            di bawah.
          </p>
        </div>
      </div>
    </section>
  );
}
