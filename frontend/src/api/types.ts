export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}
export interface Envelope<T> {
  success: true;
  data: T;
  message: string;
  meta?: PageMeta;
}
export interface Speciality {
  id: string;
  name: string;
  description?: string | null;
}
export interface Doctor {
  id: string;
  fullName: string;
  bio: string | null;
  speciality: Speciality;
}
export interface Schedule {
  id: string;
  doctorId: string;
  startTime: string;
  endTime: string;
  status: 'AVAILABLE' | 'BOOKED' | 'UNAVAILABLE';
}
export interface PatientProfile {
  id: string;
  fullName: string;
  birthDate: string | null;
  phoneNumber: string | null;
}
export interface User {
  id: string;
  email: string;
  role: 'PATIENT' | 'DOCTOR' | 'ADMIN';
  isActive: boolean;
  patient?: PatientProfile | null;
}
export interface LoginResult {
  accessToken: string;
  expiresIn: number;
  user: User;
}
export type AppointmentStatus =
  'CONFIRMED' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW';
export interface Appointment {
  id: string;
  status: AppointmentStatus;
  reason: string | null;
  startTime: string;
  endTime: string;
  scheduleId: string;
  schedule: { doctor: Doctor };
  patient: { id: string; fullName: string };
}
