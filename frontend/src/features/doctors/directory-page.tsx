import type { FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { request, queryString } from '../../api/client';
import type { Doctor, Speciality } from '../../api/types';
import {
  Avatar,
  Button,
  Empty,
  Loading,
  Pagination,
  QueryError,
} from '../../components/ui';

export function DirectoryPage() {
  const [params, setParams] = useSearchParams();
  const name = params.get('name')?.slice(0, 200) || '';
  const specialityId = params.get('specialityId') || '';
  const page = Math.max(
    1,
    Math.min(100000, Math.floor(Number(params.get('page')) || 1)),
  );
  const specialities = useQuery({
    queryKey: ['specialities'],
    queryFn: ({ signal }) =>
      request<Speciality[]>('/specialities?limit=100', { signal }),
  });
  const doctors = useQuery({
    queryKey: ['doctors', name, specialityId, page],
    queryFn: ({ signal }) =>
      request<Doctor[]>(
        `/doctors${queryString({ name, specialityId, page, limit: 9 })}`,
        { signal },
      ),
  });
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const draft = String(new FormData(event.currentTarget).get('name') || '');
    setParams({
      ...(specialityId && { specialityId }),
      name: draft.trim(),
      page: '1',
    });
  }
  return (
    <>
      <section className="directory-heading">
        <div className="directory-intro">
          <span className="eyebrow directory-eyebrow">
            <span aria-hidden="true" /> PORTAL JANJI TEMU DEMO
          </span>
          <h1>Cari dokter</h1>
          <p className="muted">
            Temukan dokter dan pilih waktu konsultasi yang sesuai untuk Anda.
          </p>
          <Link to="/clinic" className="text-link directory-clinic-link">
            Lihat informasi klinik demo{' '}
            <ArrowUpRight size={17} aria-hidden="true" />
          </Link>
        </div>
        <div className="journey-card" aria-label="Cara membuat janji temu">
          <div className="journey-card-heading">
            <span className="journey-icon">
              <CalendarDays size={21} aria-hidden="true" />
            </span>
            <div>
              <strong>Janji temu, lebih mudah</strong>
              <span>Mulai dalam tiga langkah</span>
            </div>
          </div>
          <ol className="journey-steps">
            <li>
              <Search size={15} aria-hidden="true" />
              <span>Cari dokter</span>
            </li>
            <li>
              <CalendarDays size={15} aria-hidden="true" />
              <span>Pilih jadwal</span>
            </li>
            <li>
              <Check size={15} aria-hidden="true" />
              <span>Konfirmasi</span>
            </li>
          </ol>
        </div>
      </section>
      <form className="search-bar" onSubmit={search}>
        <label className="search-input">
          <Search size={20} aria-hidden="true" />
          <span className="sr-only">Cari nama dokter</span>
          <input
            placeholder="Cari nama dokter…"
            key={name}
            name="name"
            defaultValue={name}
            maxLength={200}
          />
        </label>
        <label className="speciality-filter">
          <SlidersHorizontal size={18} aria-hidden="true" />
          <span className="sr-only">Spesialisasi</span>
          <select
            value={specialityId}
            onChange={(event) => {
              setParams({
                ...(name && { name }),
                ...(event.target.value && { specialityId: event.target.value }),
                page: '1',
              });
            }}
          >
            <option value="">Semua spesialisasi</option>
            {specialities.data?.data.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit">
          Cari dokter
          <Search size={17} />
        </Button>
      </form>
      {specialities.isError && (
        <QueryError
          error={specialities.error}
          retry={() => void specialities.refetch()}
        />
      )}
      <div className="section-heading">
        <h2>Dokter tersedia</h2>
        {doctors.data && (
          <span className="muted">
            {doctors.data.meta?.total ?? doctors.data.data.length} hasil
            {name ? ` untuk “${name}”` : ''}
          </span>
        )}
      </div>
      {doctors.isPending ? (
        <Loading label="Mencari dokter…" />
      ) : doctors.isError ? (
        <QueryError
          error={doctors.error}
          retry={() => void doctors.refetch()}
        />
      ) : doctors.data.data.length === 0 ? (
        <Empty title="Belum ada dokter yang cocok">
          Coba nama lain atau ubah filter spesialisasi.{' '}
          <button
            className="text-button"
            onClick={() => {
              setParams({});
            }}
          >
            Hapus filter
          </button>
        </Empty>
      ) : (
        <div className="doctor-grid">
          {doctors.data.data.map((doctor) => (
            <article className="doctor-card" key={doctor.id}>
              <div className="doctor-card-top">
                <Avatar name={doctor.fullName} />
                <span className="speciality-tag">{doctor.speciality.name}</span>
              </div>
              <h3>{doctor.fullName}</h3>
              <p className="doctor-bio">
                {doctor.bio ||
                  'Lihat profil dan jadwal konsultasi yang tersedia.'}
              </p>
              <div className="doctor-card-footer">
                <span className="small muted">Profil dokter demo</span>
                <Link to={`/doctors/${doctor.id}`} className="text-link">
                  Lihat jadwal
                  <ArrowUpRight size={17} />
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
      <Pagination
        meta={doctors.data?.meta}
        page={page}
        onPage={(value) => {
          setParams({
            ...(name && { name }),
            ...(specialityId && { specialityId }),
            page: String(value),
          });
        }}
      />
    </>
  );
}
