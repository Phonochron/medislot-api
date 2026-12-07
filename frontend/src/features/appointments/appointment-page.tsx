import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '../../app/session';
import { ApiError, errorMessage } from '../../api/client';
import type { Appointment, Schedule } from '../../api/types';
import {
  Alert,
  BackLink,
  Button,
  Loading,
  QueryError,
  Status,
} from '../../components/ui';
import { canChangeAppointment, dateLabel, timeLabel } from '../../lib/date';
import { SlotPicker } from '../doctors/slot-picker';
import { AppointmentSummary } from '../../components/appointment-summary';
import { ClinicLocation, VisitInstructions } from '../clinic/clinic-info';
import { BookingConfirmation } from './booking-confirmation';

type Action = 'reschedule' | 'cancel' | null;
export function AppointmentPage() {
  const { appointmentId = '' } = useParams();
  const { api, session } = useSession();
  const client = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const [action, setAction] = useState<Action>(null);
  const [slot, setSlot] = useState<Schedule | null>(null);
  const [reason, setReason] = useState('');
  const [validation, setValidation] = useState('');
  const [success, setSuccess] = useState('');
  const [review, setReview] = useState(false);
  const detail = useQuery({
    queryKey: ['appointment', session?.user.id, appointmentId],
    queryFn: ({ signal }) =>
      api<Appointment>(`/appointments/${appointmentId}`, { signal }),
    staleTime: 0,
  });
  const change = useMutation({
    mutationFn: ({
      kind,
      body,
    }: {
      kind: 'reschedule' | 'cancellation';
      body: unknown;
    }) =>
      api<Appointment>(`/appointments/${appointmentId}/${kind}`, {
        method: 'PATCH',
        body,
      }),
    onSuccess: (result, variables) => {
      client.setQueryData(
        ['appointment', session?.user.id, appointmentId],
        result,
      );
      setSuccess(
        variables.kind === 'reschedule'
          ? 'Jadwal appointment berhasil diubah.'
          : 'Appointment berhasil dibatalkan.',
      );
      setAction(null);
      setSlot(null);
      setReason('');
      setReview(false);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'SLOT_UNAVAILABLE') {
        setSlot(null);
        setReview(false);
      }
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ['appointment'] });
      void client.invalidateQueries({ queryKey: ['appointments'] });
      void client.invalidateQueries({ queryKey: ['schedules'] });
    },
  });
  if (detail.isPending) return <Loading />;
  if (detail.isError)
    return (
      <>
        <BackLink to="/appointments">Appointment saya</BackLink>
        <QueryError error={detail.error} retry={() => void detail.refetch()} />
      </>
    );
  const appointment = detail.data.data;
  const doctor = appointment.schedule.doctor;
  const canChange = canChangeAppointment(
    appointment.status,
    appointment.startTime,
  );
  function begin(kind: Action) {
    if (location.state)
      navigate(location.pathname, { replace: true, state: null });
    setAction(kind);
    setSuccess('');
    setSlot(null);
    setReason('');
    setReview(false);
    setValidation('');
    change.reset();
  }
  function cancel(event: FormEvent) {
    event.preventDefault();
    if (!reason.trim()) {
      setValidation('Tuliskan alasan pembatalan terlebih dahulu.');
      return;
    }
    change.mutate({ kind: 'cancellation', body: { reason: reason.trim() } });
  }
  const bookingConfirmed =
    appointment.status === 'CONFIRMED' &&
    (location.state as { bookingConfirmed?: boolean } | null)?.bookingConfirmed;
  return (
    <>
      <BackLink to="/appointments">Appointment saya</BackLink>
      <div className="page-heading">
        <div>
          <span className="eyebrow">DETAIL APPOINTMENT</span>
          <h1>Jadwal konsultasi Anda</h1>
        </div>
        <Status status={appointment.status} />
      </div>
      {bookingConfirmed && <BookingConfirmation />}
      {success && <Alert success>{success}</Alert>}
      <div className="detail-layout appointment-layout">
        <section className="panel appointment-detail">
          <h2>Ringkasan janji temu</h2>
          <p className="muted">Informasi jadwal dan lokasi konsultasi demo.</p>
          <AppointmentSummary
            doctor={doctor}
            startTime={appointment.startTime}
            endTime={appointment.endTime}
            patientName={appointment.patient.fullName}
            reason={appointment.reason}
          />
          <p className="small muted">
            Referensi appointment:{' '}
            <span className="reference">{appointment.id}</span>
          </p>
        </section>
        <section className="panel management-panel">
          <h2>Kelola appointment</h2>
          {canChange ? (
            <>
              <p className="muted">
                Perubahan tersedia sebelum konsultasi dimulai. Reschedule
                berlaku untuk dokter yang sama.
              </p>
              <div className="form-stack">
                <Button
                  variant="secondary"
                  onClick={() => begin('reschedule')}
                  disabled={change.isPending}
                >
                  Ubah jadwal
                </Button>
                <Button
                  variant="danger"
                  onClick={() => begin('cancel')}
                  disabled={change.isPending}
                >
                  Batalkan appointment
                </Button>
              </div>
            </>
          ) : (
            <p className="muted">
              Appointment sudah{' '}
              {appointment.status === 'CONFIRMED'
                ? 'dimulai'
                : 'berstatus akhir'}
              . Jadwal ini tidak dapat diubah atau dibatalkan lagi.
            </p>
          )}
          {appointment.status === 'CONFIRMED' && (
            <>
              <hr />
              <ClinicLocation />
              <VisitInstructions />
            </>
          )}
        </section>
      </div>
      {action && canChange && (
        <section
          className="panel action-panel"
          aria-label={
            action === 'cancel' ? 'Konfirmasi pembatalan' : 'Ubah jadwal'
          }
        >
          <h2>
            {action === 'cancel'
              ? 'Batalkan appointment ini?'
              : 'Pilih jadwal pengganti'}
          </h2>
          {change.isError && (
            <Alert>
              {errorMessage(change.error)}{' '}
              <Link to="/appointments">Periksa riwayat</Link>
            </Alert>
          )}
          {validation && <Alert>{validation}</Alert>}
          {action === 'cancel' ? (
            <form onSubmit={cancel} className="form-stack">
              <p className="muted">
                Jadwal Anda akan dilepas. Jika ingin tetap konsultasi, pilih
                ubah jadwal.
              </p>
              <label>
                Alasan pembatalan
                <textarea
                  required
                  maxLength={500}
                  rows={3}
                  value={reason}
                  onChange={(event) => {
                    setReason(event.target.value);
                    setValidation('');
                  }}
                />
              </label>
              <div className="actions">
                <Button type="submit" variant="danger" busy={change.isPending}>
                  Ya, batalkan appointment
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={change.isPending}
                  onClick={() => begin(null)}
                >
                  Pertahankan appointment
                </Button>
              </div>
            </form>
          ) : (
            <>
              {review && slot ? (
                <>
                  <dl className="summary-list">
                    <div>
                      <dt>Jadwal saat ini</dt>
                      <dd>
                        {dateLabel(appointment.startTime)} ·{' '}
                        {timeLabel(appointment.startTime)} WIB
                      </dd>
                    </div>
                    <div>
                      <dt>Jadwal baru</dt>
                      <dd>
                        {dateLabel(slot.startTime)} ·{' '}
                        {timeLabel(slot.startTime)}–{timeLabel(slot.endTime)}{' '}
                        WIB
                      </dd>
                    </div>
                  </dl>
                  <div className="actions">
                    <Button
                      busy={change.isPending}
                      onClick={() =>
                        change.mutate({
                          kind: 'reschedule',
                          body: { scheduleId: slot.id },
                        })
                      }
                    >
                      Konfirmasi perubahan
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={change.isPending}
                      onClick={() => {
                        setReview(false);
                        setSlot(null);
                      }}
                    >
                      Pilih jadwal lain
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <SlotPicker
                    doctorId={doctor.id}
                    selected={slot}
                    onSelect={setSlot}
                  />
                  <div className="actions">
                    <Button disabled={!slot} onClick={() => setReview(true)}>
                      Periksa jadwal baru
                    </Button>
                    <Button variant="secondary" onClick={() => begin(null)}>
                      Kembali
                    </Button>
                  </div>
                </>
              )}
            </>
          )}
        </section>
      )}
    </>
  );
}
