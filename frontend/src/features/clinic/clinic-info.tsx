import { Link } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import { clinicDetails } from '../../config/clinic';

export function ClinicLocation() {
  return (
    <div className="clinic-location">
      <MapPin size={18} aria-hidden="true" />
      <div>
        <strong>{clinicDetails.name}</strong>
        <p>
          {clinicDetails.address} · {clinicDetails.serviceLocation}
        </p>
        <Link to="/clinic" className="text-link">
          Informasi klinik demo
        </Link>
      </div>
    </div>
  );
}

export function VisitInstructions() {
  return (
    <section
      className="visit-instructions"
      aria-label="Petunjuk kedatangan demo"
    >
      <h2>Petunjuk kedatangan</h2>
      <p className="small muted">
        Contoh untuk demo. Klinik dan lokasi ini tidak nyata.
      </p>
      <ol>
        {clinicDetails.arrivalInstructions.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ol>
    </section>
  );
}
