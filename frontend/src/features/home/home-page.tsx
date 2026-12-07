import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarDays,
  Clock3,
  RefreshCw,
  UserRound,
} from 'lucide-react';
import { useSession } from '../../app/session';
import { Button, Loading, QueryError, Status } from '../../components/ui';
import { dateLabel, dayKey, timeLabel, todayWib } from '../../lib/date';
import { loadNextAppointment } from './next-appointment';

export function HomePage() {
  const { api, session } = useSession();
  const upcoming = useQuery({
    queryKey: ['appointments', session?.user.id, 'next'],
    queryFn: ({ signal }) => loadNextAppointment(api, signal),
    staleTime: 0,
  });
  const next = upcoming.data;
  const { refetch } = upcoming;
  useEffect(() => {
    if (!next) return;
    const delay = Math.min(
      Math.max(1000, new Date(next.startTime).getTime() - Date.now() + 1),
      2147483647,
    );
    const timer = window.setTimeout(() => void refetch(), delay);
    return () => window.clearTimeout(timer);
  }, [next, refetch, upcoming.dataUpdatedAt]);

  return (
    <div className="patient-home">
      <div className="home-heading">
        <div>
          <h1>Beranda</h1>
          <p className="muted">
            Lihat jadwal terdekat dan kelola janji temu Anda.
          </p>
        </div>
        <Link className="button button-primary" to="/">
          Buat janji temu <ArrowRight size={17} aria-hidden="true" />
        </Link>
      </div>

      <div className="home-grid">
        <section
          className="home-next"
          aria-labelledby="next-heading"
          aria-busy={upcoming.isFetching}
        >
          <div className="home-section-heading">
            <h2 id="next-heading">Janji temu terdekat</h2>
            <Button
              variant="quiet"
              busy={upcoming.isFetching}
              onClick={() => void refetch()}
              aria-label="Perbarui jadwal"
            >
              <RefreshCw size={17} aria-hidden="true" />
            </Button>
          </div>
          {upcoming.isPending ? (
            <Loading label="Memuat janji temu…" />
          ) : upcoming.isError ? (
            <QueryError error={upcoming.error} retry={() => void refetch()} />
          ) : next ? (
            <>
              <div className="home-appointment-date">
                <CalendarDays size={19} aria-hidden="true" />
                <span>{dateLabel(next.startTime)}</span>
                {dayKey(next.startTime) === todayWib() && (
                  <span className="home-today">Hari ini</span>
                )}
              </div>
              <div className="home-appointment-main">
                <h3>{next.schedule.doctor.fullName}</h3>
                <p className="muted">{next.schedule.doctor.speciality.name}</p>
                <p className="home-time">
                  <Clock3 size={18} aria-hidden="true" />
                  {timeLabel(next.startTime)}–{timeLabel(next.endTime)} WIB
                </p>
                <Status status={next.status} />
              </div>
              <div className="home-appointment-footer">
                <p className="small muted">
                  Perubahan atau pembatalan tersedia sebelum konsultasi dimulai.
                </p>
                <Link
                  className="button button-secondary"
                  to={`/appointments/${next.id}`}
                >
                  Lihat detail <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </div>
            </>
          ) : (
            <div className="home-empty">
              <CalendarDays size={28} aria-hidden="true" />
              <h3>Belum ada janji temu mendatang</h3>
              <p className="muted">
                Cari dokter dan pilih jadwal yang sesuai untuk membuat janji
                temu.
              </p>
              <Link className="text-link" to="/">
                Cari dokter <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          )}
        </section>

        <aside className="home-links" aria-label="Akses pasien">
          <h2>Kelola janji temu</h2>
          <Link
            to="/appointments"
            className="home-shortcut home-shortcut-history"
          >
            <CalendarDays
              className="home-shortcut-icon"
              size={22}
              aria-hidden="true"
            />
            <div>
              <strong>Semua janji temu</strong>
              <span>Lihat jadwal dan riwayat konsultasi.</span>
            </div>
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
          <Link to="/profile" className="home-shortcut home-shortcut-profile">
            <UserRound
              className="home-shortcut-icon"
              size={22}
              aria-hidden="true"
            />
            <div>
              <strong>Profil pasien</strong>
              <span>Periksa dan perbarui informasi dasar.</span>
            </div>
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
          <p className="home-time-note">Tanggal dan waktu menggunakan WIB.</p>
        </aside>
      </div>
    </div>
  );
}
