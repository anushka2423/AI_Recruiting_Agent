import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { supabaseConfigured } from '../src/config/env.js';

// Most tests act as a signed-in admin; the sign-in rules themselves are tested in auth.test.js.
const asAdmin = (req, _res, next) => { req.user = { id: 'u1', label: 'Test Admin', role: 'admin', isAdmin: true }; next(); };
const app = createApp({ authenticate: asAdmin });

test('health is public and reports configuration', async () => {
  const res = await request(app).get('/api/health').expect(200);
  assert.equal(res.body.status, 'ok');
  assert.ok(['configured', 'not_configured'].includes(res.body.supabase));
});

test('unknown routes return a JSON 404', async () => {
  const res = await request(app).get('/api/nope').expect(404);
  assert.equal(res.body.error.code, 'not_found');
});

test('invalid input is rejected before touching the database', async () => {
  const res = await request(app).post('/api/roles').send({ title: 'x' }).expect(400);
  assert.equal(res.body.error.code, 'validation_error');
  assert.ok(res.body.error.details.branch);
});

test('malformed ids are rejected', async () => {
  await request(app).get('/api/roles/not-a-uuid').expect(400);
});

test('data routes explain a missing database configuration', { skip: supabaseConfigured }, async () => {
  const res = await request(app).get('/api/roles').expect(503);
  assert.equal(res.body.error.code, 'supabase_not_configured');
});

import { findContact } from '../src/utils/resumeContact.js';

test('contact details are found in resume text', () => {
  const t = 'Asha Verma\nasha.verma@example.org | +91 98765 43210\nExperience 2019 - 2022 2023\nGurgaon';
  assert.deepEqual(findContact(t), { email: 'asha.verma@example.org', phone: '+91 98765 43210' });
  assert.deepEqual(findContact('No contact here. 2019 - 2022'), { email: null, phone: null });
  assert.equal(findContact('call (415) 555-2671').phone, '(415) 555-2671');
});
