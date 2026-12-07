import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock3, Check } from 'lucide-react';
import { ApiError, errorMessage, request } from '../../api/client';
import type { Appointment, Doctor, Schedule } from '../../api/types';
import { useSession } from '../../app/session';
import {
  Alert,
  Avatar,
  BackLink,
  Button,
  Loading,
  QueryError,
} from '../../components/ui';
import { SlotPicker } from './slot-picker';
import { ClinicLocation } from '../clinic/clinic-info';
import { AppointmentSummary } from '../../components/appointment-summary';

export function DoctorPage() {
  const { doctorId = '' } = useParams();
  const { session, api } = useSession();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [selected, setSelected] = useState<Schedule | null>(null);
  const [reason, setReason] = useState('');
  const [review, setReview] = useState(false);
  const doctor = useQuery({
    queryKey: ['doctor', doctorId],
    queryFn: ({ signal }) =>
      request<Doctor>(`/doctors/${doctorId}`, { signal }),
  });
  const booking = useMutation({
    mutationFn: async () => {
      if (!selected) throw new Error('No schedule');
      return api<Appointment>('/appointments', {
        method: 'POST',
        body: {
          scheduleId: selected.id,
          ...(reason.trim() && { reason: reason.trim() }),
        },
      });
    },
    onSuccess: (result) => {
      client.setQueryData(
        ['appointment', session?.user.id, result.data.id],
        result,
      );
      navigate(`/appointments/${result.data.id}`, {
        replace: true,
        state: {
          bookingConfirmed: true,
        },
      });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'SLOT_UNAVAILABLE') {
        setSelected(null);
        setReview(false);
      }
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ['schedules', doctorId] });
      void client.invalidateQueries({ queryKey: ['appointments'] });
    },
  });
  if (doctor.isPending) return <Loading label="Memuat profil dokter…" />;
  if (doctor.isError)
    return (
      <>
        <BackLink to="/">Cari dokter</BackLink>
        <QueryError error={doctor.error} retry={() => void doctor.refetch()} />
      </>
    );
  const profile = doctor.data.data;
  function choose(slot: Schedule | null) {
    setSelected(slot);
    setReview(false);
    booking.reset();
  }
  function reviewBooking(event: FormEvent) {
    event.preventDefault();
    if (selected) setReview(true);
  }
  return (
    <>
      <BackLink to="/">Kembali ke pencarian</BackLink>
      <div className="detail-layout">
        <aside className="panel doctor-profile">
          <Avatar name={profile.fullName} large />
          <span className="speciality-tag">{profile.speciality.name}</span>
          <h1>{profile.fullName}</h1>
          <p className="muted">
            {profile.bio ||
              'Profil dokter untuk demonstrasi pemesanan appointment.'}
          </p>
          <hr />
          <ClinicLocation />
          <div className="icon-line">
            <Clock3 size={18} />
            <span>Semua waktu ditampilkan dalam WIB</span>
          </div>
          <p className="small muted">
            Dokter dan jadwal pada aplikasi ini merupakan data demo.
          </p>
        </aside>
        <section className="panel booking-panel">
          <span className="eyebrow">
            {review ? 'LANGKAH 2 DARI 2' : 'LANGKAH 1 DARI 2'}
          </span>
          <h2>
            {review ? 'Periksa janji temu Anda' : 'Pilih waktu konsultasi'}
          </h2>
          <p className="muted">
            {review
              ? 'Pastikan dokter dan waktunya sesuai sebelum konfirmasi.'
              : 'Pilih satu jadwal yang sesuai. Ketersediaan diperiksa kembali saat konfirmasi.'}
          </p>
          {booking.isError && (
            <Alert>
              {errorMessage(booking.error)}{' '}
              <Link to="/appointments">Periksa appointment saya</Link>
            </Alert>
          )}
          {review && selected ? (
            <>
              <AppointmentSummary
                doctor={profile}
                startTime={selected.startTime}
                endTime={selected.endTime}
                reason={reason}
              />
              <p className="small muted">
                Anda dapat mengubah jadwal atau membatalkan sebelum appointment
                dimulai.
              </p>
              <div className="actions">
                <Button
                  busy={booking.isPending}
                  onClick={() => booking.mutate()}
                >
                  <Check size={17} />
                  Konfirmasi janji temu
                </Button>
                <Button
                  variant="secondary"
                  disabled={booking.isPending}
                  onClick={() => setReview(false)}
                >
                  Ubah pilihan
                </Button>
              </div>
            </>
          ) : (
            <form onSubmit={reviewBooking}>
              <SlotPicker
                doctorId={doctorId}
                selected={selected}
                onSelect={choose}
              />
              <label className="reason-field">
                Alasan konsultasi{' '}
                <span className="field-hint">
                  Opsional · maksimal 500 karakter
                </span>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Tuliskan alasan konsultasi dengan data sintetis."
                />
              </label>
              {session ? (
                <Button type="submit" disabled={!selected}>
                  Lanjut ke konfirmasi
                </Button>
              ) : (
                <div className="login-prompt">
                  <p>Masuk sebagai pasien untuk mengonfirmasi appointment.</p>
                  <Link
                    to="/login"
                    state={{ from: `/doctors/${doctorId}` }}
                    className="button button-primary"
                  >
                    Masuk untuk booking
                  </Link>
                </div>
              )}
            </form>
          )}
        </section>
      </div>
    </>
  );
}
