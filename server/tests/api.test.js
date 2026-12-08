import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { supabaseConfigured } from '../src/config/env.js';

const app = createApp();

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
  assert.ok(res.body.error.details.team);
});

test('malformed ids are rejected', async () => {
  await request(app).get('/api/roles/not-a-uuid').expect(400);
});

test('data routes explain a missing database configuration', { skip: supabaseConfigured }, async () => {
  const res = await request(app).get('/api/roles').expect(503);
  assert.equal(res.body.error.code, 'supabase_not_configured');
});

test('discovery routes validate their input', async () => {
  const id = '00000000-0000-0000-0000-000000000001';
  await request(app).post(`/api/roles/${id}/discovery/run`).send({ jobTitles: [] }).expect(400);
  await request(app).post('/api/roles/not-a-uuid/discovery/plan').expect(400);
});

import { findContact } from '../src/utils/resumeContact.js';

test('contact details are found in resume text', () => {
  const t = 'Asha Verma\nasha.verma@example.org | +91 98765 43210\nExperience 2019 - 2022 2023\nGurgaon';
  assert.deepEqual(findContact(t), { email: 'asha.verma@example.org', phone: '+91 98765 43210' });
  assert.deepEqual(findContact('No contact here. 2019 - 2022'), { email: null, phone: null });
  assert.equal(findContact('call (415) 555-2671').phone, '(415) 555-2671');
});
