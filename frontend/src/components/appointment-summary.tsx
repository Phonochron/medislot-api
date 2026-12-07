import { dateLabel, timeLabel } from '../lib/date';
import { clinicDetails } from '../config/clinic';
import type { Doctor } from '../api/types';

export function AppointmentSummary({
  doctor,
  startTime,
  endTime,
  reason,
  patientName,
}: {
  doctor: Doctor;
  startTime: string;
  endTime: string;
  reason: string | null;
  patientName?: string;
}) {
  return (
    <dl className="summary-list">
      <div>
        <dt>Dokter</dt>
        <dd>{doctor.fullName}</dd>
      </div>
      <div>
        <dt>Spesialisasi</dt>
        <dd>{doctor.speciality.name}</dd>
      </div>
      {patientName && (
        <div>
          <dt>Nama pasien</dt>
          <dd>{patientName}</dd>
        </div>
      )}
      <div>
        <dt>Tanggal</dt>
        <dd>{dateLabel(startTime)}</dd>
      </div>
      <div>
        <dt>Waktu</dt>
        <dd>
          {timeLabel(startTime)}–{timeLabel(endTime)} WIB
        </dd>
      </div>
      <div>
        <dt>Lokasi konsultasi</dt>
        <dd>
          {clinicDetails.address} · {clinicDetails.serviceLocation}
        </dd>
      </div>
      <div>
        <dt>Alasan konsultasi</dt>
        <dd>{reason?.trim() || 'Tidak diisi'}</dd>
      </div>
    </dl>
  );
}
