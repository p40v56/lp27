import { z } from 'zod';

export const invitationInput = z.object({
  groupId: z.string().uuid().nullable(),
  groupName: z.string().trim().max(200),
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(254).transform(value => value.toLowerCase()),
  locale: z.enum(['fr', 'en', 'ar']),
  companions: z.array(z.string().trim().min(1).max(200)).max(20),
  events: z.array(z.string().uuid()).min(1).transform(values => [...new Set(values)]),
  slots: z.number().int().min(0).max(10),
  // The head of family is written to on WhatsApp too: their number, and the word that they agreed to it.
  whatsapp: z.string().trim().min(4).max(40),
  consent: z.literal(true),
}).refine(value => value.groupId !== null || value.groupName.length > 0, {
  message: 'Nom du groupe requis.', path: ['groupName'],
});

export function recipientIdentityChanged(previous: string, next: string) {
  return previous.trim().toLowerCase() !== next.trim().toLowerCase();
}