import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CalendarDays, Clock3 } from 'lucide-react';
import { useSession } from '../../app/session';
import { queryString } from '../../api/client';
import type { Appointment, AppointmentStatus } from '../../api/types';
import {
  Empty,
  Loading,
  Pagination,
  QueryError,
  Status,
  statusLabels,
} from '../../components/ui';
import { dateLabel, timeLabel } from '../../lib/date';

export function AppointmentsPage() {
  const { api, session } = useSession();
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const appointments = useQuery({
    queryKey: ['appointments', session?.user.id, status, page],
    queryFn: ({ signal }) =>
      api<Appointment[]>(
        `/appointments/me${queryString({ status, page, limit: 10 })}`,
        { signal },
      ),
    staleTime: 0,
  });
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">JADWAL ANDA, DALAM SATU TEMPAT</span>
          <h1>Appointment saya</h1>
          <p className="muted">
            Lihat jadwal, ubah waktu, atau kelola riwayat konsultasi Anda.
          </p>
        </div>
        <Link className="button button-primary" to="/">
          Cari dokter
          <ArrowRight size={17} />
        </Link>
      </div>
      <div className="list-toolbar">
        <label>
          Status appointment
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">Semua status</option>
            {Object.entries(statusLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <span className="small muted">Waktu Indonesia Barat (WIB)</span>
      </div>
      {appointments.isPending ? (
        <Loading />
      ) : appointments.isError ? (
        <QueryError
          error={appointments.error}
          retry={() => void appointments.refetch()}
        />
      ) : appointments.data.data.length === 0 ? (
        <Empty
          title={
            status
              ? 'Tidak ada appointment dengan status ini'
              : 'Belum ada appointment'
          }
        >
          Mulai dengan mencari dokter dan memilih jadwal.{' '}
          <Link to="/">Cari dokter</Link>
        </Empty>
      ) : (
        <div className="appointment-list">
          {appointments.data.data.map((appointment) => (
            <article className="panel appointment-card" key={appointment.id}>
              <div>
                <Status status={appointment.status as AppointmentStatus} />
                <h2>{appointment.schedule.doctor.fullName}</h2>
                <p className="muted">
                  {appointment.schedule.doctor.speciality.name}
                </p>
              </div>
              <div className="appointment-time">
                <span>
                  <CalendarDays size={17} />
                  {dateLabel(appointment.startTime)}
                </span>
                <span>
                  <Clock3 size={17} />
                  {timeLabel(appointment.startTime)}–
                  {timeLabel(appointment.endTime)} WIB
                </span>
              </div>
              <Link
                className="button button-secondary"
                to={`/appointments/${appointment.id}`}
              >
                Lihat detail
                <ArrowRight size={16} />
              </Link>
            </article>
          ))}
        </div>
      )}
      <Pagination meta={appointments.data?.meta} page={page} onPage={setPage} />
    </>
  );
}
