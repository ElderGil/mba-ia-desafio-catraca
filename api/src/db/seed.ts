import type { Pool } from 'pg';
import { hashPassword } from '../lib/password.js';

export const SEED_USERS = [
  {
    id: 'usr_org_a',
    name: 'Organizador A',
    email: 'org-a@catraca.dev',
    password: 'OrgA@1234',
    role: 'organizer' as const,
  },
  {
    id: 'usr_org_b',
    name: 'Organizador B',
    email: 'org-b@catraca.dev',
    password: 'OrgB@1234',
    role: 'organizer' as const,
  },
  {
    id: 'usr_part_1',
    name: 'Participante Seed',
    email: 'participante@catraca.dev',
    password: 'Part@1234',
    role: 'participant' as const,
  },
];

export async function runSeed(pool: Pool): Promise<void> {
  for (const user of SEED_USERS) {
    const passwordHash = hashPassword(user.password);
    await pool.query(
      `INSERT INTO users (id, name, email, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO NOTHING`,
      [user.id, user.name, user.email.toLowerCase(), passwordHash, user.role],
    );
  }
}
