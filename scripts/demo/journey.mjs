import assert from 'node:assert/strict';

export async function runJourney(http, accounts) {
  const login = async (account, name) =>
    (
      await http({
        name: `Login ${name}`,
        method: 'POST',
        path: '/auth/login',
        body: account,
      })
    ).data.accessToken;
  const admin = await login(accounts.admin, 'admin');
  const speciality = (
    await http({
      name: 'Create synthetic speciality',
      method: 'POST',
      path: '/specialities',
      token: admin,
      expected: 201,
      body: { name: 'Synthetic Demo General Practice' },
    })
  ).data;
  const doctor = (
    await http({
      name: 'Provision synthetic doctor',
      method: 'POST',
      path: '/doctors',
      token: admin,
      expected: 201,
      body: {
        ...accounts.doctor,
        fullName: 'Synthetic Demo Doctor',
        specialityId: speciality.id,
        licenseNumber: 'DEMO-NOT-A-REAL-LICENSE',
      },
    })
  ).data;
  const doctorToken = await login(accounts.doctor, 'doctor');
  for (const [key, fullName] of [
    ['patient', 'Synthetic Demo Patient'],
    ['otherPatient', 'Synthetic Other Patient'],
  ])
    await http({
      name: `Register ${key}`,
      method: 'POST',
      path: '/auth/register',
      expected: 201,
      body: { ...accounts[key], fullName },
    });
  const patient = await login(accounts.patient, 'patient');
  const otherPatient = await login(accounts.otherPatient, 'other patient');
  const start = Date.now() + 7 * 86400000;
  const slot = async (offset) =>
    (
      await http({
        name: `Create future slot ${offset === 0 ? 'A' : 'B'}`,
        method: 'POST',
        path: '/schedules',
        token: doctorToken,
        expected: 201,
        body: {
          startTime: new Date(start + offset).toISOString(),
          endTime: new Date(start + offset + 1800000).toISOString(),
        },
      })
    ).data;
  const first = await slot(0),
    target = await slot(3600000);
  const directory = await http({
    name: 'Read public doctor directory',
    path: '/doctors',
  });
  assert.ok(directory.data.some((row) => row.id === doctor.id));
  assert.ok(
    !JSON.stringify(directory).match(/passwordHash|licenseNumber|email/),
  );
  const schedules = await http({
    name: 'Read available schedules',
    path: `/doctors/${doctor.id}/schedules`,
    route: '/doctors/:id/schedules',
  });
  assert.equal(schedules.data.length, 2);
  const appointment = (
    await http({
      name: 'Book slot A',
      method: 'POST',
      path: '/appointments',
      token: patient,
      expected: 201,
      body: {
        scheduleId: first.id,
        reason: 'Synthetic portfolio demonstration',
      },
    })
  ).data;
  assert.equal(appointment.status, 'CONFIRMED');
  await http({
    name: 'Reject second booking of occupied slot',
    method: 'POST',
    path: '/appointments',
    token: otherPatient,
    expected: 409,
    body: { scheduleId: first.id },
  });
  await http({
    name: 'Reject unrelated patient detail access',
    path: `/appointments/${appointment.id}`,
    route: '/appointments/:id',
    token: otherPatient,
    expected: 404,
  });
  const detail = (
    await http({
      name: 'Doctor reads own appointment',
      path: `/appointments/${appointment.id}`,
      route: '/appointments/:id',
      token: doctorToken,
    })
  ).data;
  assert.equal(detail.reason, 'Synthetic portfolio demonstration');
  const moved = (
    await http({
      name: 'Reschedule A to B',
      method: 'PATCH',
      path: `/appointments/${appointment.id}/reschedule`,
      route: '/appointments/:id/reschedule',
      token: patient,
      body: { scheduleId: target.id },
    })
  ).data;
  assert.equal(moved.scheduleId, target.id);
  assert.equal(moved.startTime, target.startTime);
  for (const name of [
    'Cancel appointment',
    'Repeat cancellation without new event',
  ])
    await http({
      name,
      method: 'PATCH',
      path: `/appointments/${appointment.id}/cancellation`,
      route: '/appointments/:id/cancellation',
      token: patient,
      body: { reason: 'Synthetic cancellation demonstration' },
    });
  const own = (
    await http({
      name: 'Read patient appointment history',
      path: '/appointments/me',
      token: patient,
    })
  ).data;
  assert.equal(own.length, 1);
  assert.equal(own[0].status, 'CANCELLED');
  const available = await http({
    name: 'Both slots available again',
    path: `/doctors/${doctor.id}/schedules`,
    route: '/doctors/:id/schedules',
  });
  assert.equal(available.data.length, 2);
  return appointment.id;
}
