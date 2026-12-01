import request from 'supertest';
import type { Express } from 'express';
import { fixture } from './fixture.ts';

export const accountOrigin = 'http://127.0.0.1:5173';
export const ownerPassword = 'test-only-password';
export const operatorPassword = 'Operator-pass-1';
export const nextOperatorPassword = 'New-operator-pass-1';

export async function accountFixture() {
  const c = await fixture();
  const web = await loginWeb(c.app, 'owner', ownerPassword);
  return { ...c, web };
}

export async function loginWeb(app: Express, username: string, password: string) {
  const agent = request.agent(app);
  await agent
    .post('/api/v1/auth/login')
    .send({ username, password, channel: 'web' })
    .expect(200);
  return agent;
}

export async function role(app: Express, username: string, password: string, channel: 'web' | 'pda' | 'miniapp') {
  const response = await request(app)
    .post('/api/v1/auth/login')
    .send({ username, password, channel })
    .expect(200);
  return response.body.data as { username: string; role: string; token?: string };
}
