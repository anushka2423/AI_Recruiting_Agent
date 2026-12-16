import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { requireAdmin } from '../src/middleware/auth.js';
import { looksLikeResume } from '../src/modules/public/public.service.js';

const as = (user) => (req, _res, next) => { req.user = user; next(); };
const admin = { id: 'a1', label: 'Ada Admin', role: 'admin', isAdmin: true };
const employee = { id: 'e1', label: 'Eli Employee', role: 'employee', isAdmin: false };

test('data routes need a sign-in', async () => {
  const app = createApp(); // the real check: no token means no access, and no database is touched
  for (const path of ['/api/roles', '/api/applications', '/api/interviews', '/api/approvals', '/api/audit', '/api/dashboard', '/api/admin/employees', '/api/team/interviewers?round=1', '/api/auth/me']) {
    const res = await request(app).get(path).expect(401);
    assert.equal(res.body.error.code, 'unauthenticated', path);
  }
  await request(app).post('/api/roles').send({}).expect(401);
});

test('health, login and the public pages do not need a sign-in', async () => {
  const app = createApp();
  await request(app).get('/api/health').expect(200);
  // These reach their own validation (400), not the sign-in check (401).
  await request(app).post('/api/auth/login').send({ email: 'nope' }).expect(400);
  await request(app).get('/api/public/jobs/not-a-uuid').expect(400);
  await request(app).post('/api/public/jobs/not-a-uuid/apply').expect(400);
});

test('employees cannot reach any admin route', async () => {
  const app = createApp({ authenticate: as(employee) });
  const calls = [
    ['get', '/api/admin/employees'], ['get', '/api/admin/designations'],
    ['post', '/api/admin/employees'], ['post', '/api/admin/designations'],
    ['patch', '/api/admin/employees/00000000-0000-0000-0000-000000000001'],
    ['delete', '/api/admin/designations/00000000-0000-0000-0000-000000000001'],
    ['post', '/api/admin/employees/00000000-0000-0000-0000-000000000001/password'],
  ];
  for (const [method, path] of calls) {
    const res = await request(app)[method](path).send({}).expect(403);
    assert.equal(res.body.error.code, 'admin_only', `${method} ${path}`);
  }
});

test('an admin passes the admin check and reaches validation', async () => {
  const app = createApp({ authenticate: as(admin) });
  const res = await request(app).post('/api/admin/employees').send({ fullName: 'x' }).expect(400);
  assert.equal(res.body.error.code, 'validation_error');
  assert.ok(res.body.error.details.email);
  assert.ok(res.body.error.details.password);
  await request(app).post('/api/admin/designations').send({ name: '' }).expect(400);
  await request(app).post('/api/admin/employees').send({ fullName: 'Eli Employee', email: 'eli@example.com', password: 'a-long-password', interviewLevels: [3] }).expect(400);
});

test('employees keep access to the normal work', async () => {
  const app = createApp({ authenticate: as(employee) });
  // Reaches validation, so the request was allowed through.
  await request(app).post('/api/roles').send({ title: 'x' }).expect(400);
  await request(app).post('/api/applications/00000000-0000-0000-0000-000000000001/interviews').send({}).expect(400);
  const me = await request(app).get('/api/auth/me').expect(200);
  assert.equal(me.body.user.role, 'employee');
});

test('interviews are booked with a team member id, not free text', async () => {
  const app = createApp({ authenticate: as(employee) });
  const res = await request(app).post('/api/applications/00000000-0000-0000-0000-000000000001/interviews')
    .send({ round: 1, interviewer: 'Someone', scheduledAt: '2030-01-01T10:00:00Z' }).expect(400);
  assert.ok(res.body.error.details.interviewerId);
});

test('requireAdmin rejects missing and non-admin users', () => {
  assert.throws(() => requireAdmin({}, {}, () => {}), (e) => e.status === 401);
  assert.throws(() => requireAdmin({ user: employee }, {}, () => {}), (e) => e.status === 403);
  let passed = false;
  requireAdmin({ user: admin }, {}, () => { passed = true; });
  assert.ok(passed);
});

test('public apply validates the form and the file', async () => {
  const app = createApp();
  const id = '00000000-0000-0000-0000-000000000001';
  const noFile = await request(app).post(`/api/public/jobs/${id}/apply`).field('fullName', 'Asha Verma').field('email', 'asha@example.org').field('phone', '9876543210').field('consent', 'true').expect(400);
  assert.equal(noFile.body.error.code, 'no_file');
  const noConsent = await request(app).post(`/api/public/jobs/${id}/apply`).field('fullName', 'Asha Verma').field('email', 'asha@example.org').field('phone', '9876543210')
    .attach('resume', Buffer.from('%PDF-1.4'), 'cv.pdf').expect(400);
  assert.ok(noConsent.body.error.details.consent);
  const badType = await request(app).post(`/api/public/jobs/${id}/apply`).field('fullName', 'Asha Verma').field('email', 'asha@example.org').field('phone', '9876543210').field('consent', 'true')
    .attach('resume', Buffer.from('hello'), 'cv.exe').expect(400);
  assert.equal(badType.body.error.code, 'bad_file_type');
});

test('apply needs a phone number', async () => {
  const res = await request(createApp()).post('/api/public/jobs/00000000-0000-0000-0000-000000000001/apply').field('fullName', 'Asha Verma').field('email', 'asha@example.org').field('consent', 'true')
    .attach('resume', Buffer.from('%PDF-1.4'), 'cv.pdf').expect(400);
  assert.ok(res.body.error.details.phone);
});

test('phone must be digits only', async () => {
  const res = await request(createApp()).post('/api/public/jobs/00000000-0000-0000-0000-000000000001/apply').field('fullName', 'Asha Verma').field('email', 'asha@example.org').field('phone', '98793r57437wed').field('consent', 'true')
    .attach('resume', Buffer.from('%PDF-1.4'), 'cv.pdf').expect(400);
  assert.ok(res.body.error.details.phone);
});

test('a filled hidden field is treated as a bot and stores nothing', async () => {
  const app = createApp();
  const res = await request(app).post('/api/public/jobs/00000000-0000-0000-0000-000000000001/apply')
    .field('fullName', 'Bot').field('email', 'bot@example.org').field('phone', '9876543210').field('consent', 'true').field('website', 'http://spam.example')
    .attach('resume', Buffer.from('%PDF-1.4'), 'cv.pdf').expect(201);
  assert.equal(res.body.applied, true);
});

test('resume files are recognised by their first bytes, not their name', () => {
  assert.ok(looksLikeResume(Buffer.from('%PDF-1.7 ...')));
  assert.ok(looksLikeResume(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0])));
  assert.ok(looksLikeResume(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0])));
  assert.ok(!looksLikeResume(Buffer.from('MZ executable')));
  assert.ok(!looksLikeResume(Buffer.alloc(0)));
});
