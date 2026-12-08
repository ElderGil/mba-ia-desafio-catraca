export type UserRole = 'organizer' | 'participant';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

declare module 'fastify' {
  interface FastifyRequest {
    user?: AuthUser;
  }
}
