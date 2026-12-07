import { Link } from 'react-router-dom';
import { BackLink } from '../../components/ui';
import { clinicDetails } from '../../config/clinic';
import { VisitInstructions } from './clinic-info';

export function ClinicPage() {
  return (
    <>
      <BackLink to="/">Cari dokter</BackLink>
      <div className="page-heading">
        <div>
          <span className="eyebrow">INFORMASI KLINIK</span>
          <h1>{clinicDetails.name}</h1>
          <p className="muted">
            Informasi sintetis untuk mencoba pengalaman janji temu.
          </p>
        </div>
      </div>
      <div className="detail-layout clinic-layout">
        <section className="panel">
          <h2>Lokasi dan layanan</h2>
          <dl className="summary-list">
            <div>
              <dt>Alamat demo</dt>
              <dd>{clinicDetails.address}</dd>
            </div>
            <div>
              <dt>Lokasi layanan</dt>
              <dd>{clinicDetails.serviceLocation}</dd>
            </div>
            <div>
              <dt>Jam operasional demo</dt>
              <dd>{clinicDetails.hours}</dd>
            </div>
            <div>
              <dt>Kontak demo</dt>
              <dd>
                {clinicDetails.contact}
                <span className="field-hint contact-hint">
                  Alamat contoh; tidak menerima pesan.
                </span>
              </dd>
            </div>
          </dl>
          <p className="small muted">
            Klinik ini tidak menyediakan layanan nyata. Waktu konsultasi pada
            demo mengikuti slot dokter yang tersedia.
          </p>
          <Link to="/" className="button button-primary">
            Cari dokter dan jadwal
          </Link>
        </section>
        <aside className="panel">
          <VisitInstructions />
        </aside>
      </div>
    </>
  );
}
