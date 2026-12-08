import crypto from 'node:crypto';
import type { Pool } from 'pg';
import { generateId } from '../lib/ids.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import type { AuthUser, UserRole } from '../types.js';

const SESSION_TTL_DAYS = 7;

export class AuthConflictError extends Error {
  constructor(message = 'E-mail já cadastrado') {
    super(message);
    this.name = 'AuthConflictError';
  }
}

export class InvalidCredentialsError extends Error {
  constructor(message = 'Credenciais inválidas') {
    super(message);
    this.name = 'InvalidCredentialsError';
  }
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

interface UserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(value: string): boolean {
  return EMAIL_RE.test(value.trim());
}

export async function createSession(pool: Pool, userId: string): Promise<string> {
  const token = crypto.randomBytes(32).toString('hex');
  await pool.query(
    `INSERT INTO sessions (token, user_id, expires_at)
     VALUES ($1, $2, NOW() + ($3 || ' days')::interval)`,
    [token, userId, String(SESSION_TTL_DAYS)],
  );
  return token;
}

export async function registerParticipant(
  pool: Pool,
  input: { name: string; email: string; password: string },
): Promise<{ user: AuthUser; sessionToken: string }> {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!name) {
    throw new ValidationError('Nome é obrigatório');
  }
  if (!isValidEmail(email)) {
    throw new ValidationError('E-mail inválido');
  }
  if (password.length < 6) {
    throw new ValidationError('Senha deve ter ao menos 6 caracteres');
  }

  const id = generateId('usr');
  const passwordHash = hashPassword(password);

  try {
    await pool.query(
      `INSERT INTO users (id, name, email, password_hash, role)
       VALUES ($1, $2, $3, $4, 'participant')`,
      [id, name, email, passwordHash],
    );
  } catch (err: unknown) {
    const pgErr = err as { code?: string };
    if (pgErr.code === '23505') {
      throw new AuthConflictError();
    }
    throw err;
  }

  const user: AuthUser = { id, name, email, role: 'participant' };
  const sessionToken = await createSession(pool, id);
  return { user, sessionToken };
}

export async function loginUser(
  pool: Pool,
  input: { email: string; password: string },
): Promise<{ user: AuthUser; sessionToken: string }> {
  const email = input.email.trim().toLowerCase();
  const res = await pool.query<UserRow>(
    'SELECT id, name, email, password_hash, role FROM users WHERE email = $1',
    [email],
  );

  const row = res.rows[0];
  if (!row || !verifyPassword(input.password, row.password_hash)) {
    throw new InvalidCredentialsError();
  }

  const sessionToken = await createSession(pool, row.id);
  return {
    user: { id: row.id, name: row.name, email: row.email, role: row.role },
    sessionToken,
  };
}

export async function logoutSession(pool: Pool, token: string): Promise<void> {
  await pool.query('DELETE FROM sessions WHERE token = $1', [token]);
}

export async function getUserBySessionToken(pool: Pool, token: string): Promise<AuthUser | null> {
  const res = await pool.query<Omit<UserRow, 'password_hash'>>(
    `SELECT u.id, u.name, u.email, u.role
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token = $1 AND s.expires_at > NOW()`,
    [token],
  );
  return res.rows[0] ?? null;
}
