import crypto from 'node:crypto';
import type { AppConfig } from '../config.js';

export type GatewayOutcome = 'approved' | 'declined';

export interface SimulatedGatewayDecision {
  outcome: GatewayOutcome;
  delayMs: number;
  last4: string;
}

const CARD_RE = /^\d{16}$/;

export function isValidCardNumber(cardNumber: string): boolean {
  return CARD_RE.test(cardNumber);
}

function randomBetween(minMs: number, maxMs: number): number {
  return crypto.randomInt(minMs, maxMs + 1);
}

export function evaluateSimulatedCard(
  cardNumber: string,
  config: Pick<AppConfig, 'gatewayFastDelayMs' | 'gatewaySlowDelayMs'>,
): SimulatedGatewayDecision {
  const last4 = cardNumber.slice(-4);

  if (last4 === '0001') {
    return {
      outcome: 'approved',
      delayMs: config.gatewayFastDelayMs ?? randomBetween(2700, 3300),
      last4,
    };
  }

  if (last4 === '0002') {
    return {
      outcome: 'declined',
      delayMs: config.gatewayFastDelayMs ?? randomBetween(2300, 3300),
      last4,
    };
  }

  if (last4 === '0003') {
    return {
      outcome: 'approved',
      delayMs: config.gatewaySlowDelayMs ?? randomBetween(31500, 36500),
      last4,
    };
  }

  if (last4 === '0004') {
    return {
      outcome: 'declined',
      delayMs: config.gatewaySlowDelayMs ?? randomBetween(31500, 36500),
      last4,
    };
  }

  return {
    outcome: 'declined',
    delayMs: config.gatewayFastDelayMs ?? randomBetween(2300, 3300),
    last4,
  };
}
