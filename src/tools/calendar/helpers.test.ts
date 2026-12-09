import { describe, expect, it } from 'vitest';
import { applyOwnResponse } from './helpers.js';

const guests = [
  { email: 'organizer@example.com', organizer: true, responseStatus: 'accepted' },
  { email: 'me@example.com', self: true, responseStatus: 'needsAction' },
  { email: 'other@example.com', responseStatus: 'needsAction', optional: true },
];

describe('applyOwnResponse', () => {
  it('sets only the caller’s reply and keeps everyone else as they were', () => {
    const { attendees, selfEmail } = applyOwnResponse(guests, 'accepted');
    expect(selfEmail).toBe('me@example.com');
    expect(attendees[1]).toMatchObject({ email: 'me@example.com', responseStatus: 'accepted' });
    expect(attendees[0]).toEqual(guests[0]);
    expect(attendees[2]).toEqual(guests[2]);
    expect(attendees).toHaveLength(3);
  });

  it('adds the note when one is given', () => {
    const { attendees } = applyOwnResponse(guests, 'tentative', 'Running late');
    expect(attendees[1]).toMatchObject({ responseStatus: 'tentative', comment: 'Running late' });
  });

  it('does not change the input array', () => {
    applyOwnResponse(guests, 'declined');
    expect(guests[1].responseStatus).toBe('needsAction');
  });

  it('refuses when the caller is not a guest', () => {
    expect(() => applyOwnResponse([guests[0]], 'accepted')).toThrow(/not on the guest list/);
    expect(() => applyOwnResponse(undefined, 'accepted')).toThrow(/not on the guest list/);
  });
});
