import type { FastMCP } from 'fastmcp';
import { UserError } from 'fastmcp';
import { z } from 'zod';
import { getCalendarClient } from '../../clients.js';
import { applyOwnResponse } from './helpers.js';

export function register(server: FastMCP) {
  server.addTool({
    name: 'respondToEvent',
    description:
      "RSVPs to a Google Calendar invitation as the signed-in user: accepted, declined or tentative, with an optional note to the organizer. Changes only the user's own reply; the event and every other guest stay as they are. For a recurring event, an instance ID (from listEvents with singleEvents) answers that one occurrence and the series ID answers them all.",
    parameters: z.strictObject({
      calendarId: z
        .string()
        .optional()
        .default('primary')
        .describe('Calendar ID. Defaults to "primary".'),
      eventId: z.string().describe('The event ID to answer (from listEvents).'),
      response: z
        .enum(['accepted', 'declined', 'tentative'])
        .describe('The reply: accepted (Yes), declined (No) or tentative (Maybe).'),
      comment: z
        .string()
        .optional()
        .describe('Optional note to the organizer, shown with the reply.'),
      sendUpdates: z
        .enum(['all', 'externalOnly', 'none'])
        .optional()
        .default('none')
        .describe(
          'Whether Google emails the organizer about the reply. The reply shows on the event either way.'
        ),
    }),
    execute: async (args, { log }) => {
      const calendar = await getCalendarClient();
      log.info(`Answering event ${args.eventId} on calendar ${args.calendarId}: ${args.response}`);

      try {
        const current = await calendar.events.get({
          calendarId: args.calendarId,
          eventId: args.eventId,
        });

        let attendees;
        let selfEmail;
        try {
          ({ attendees, selfEmail } = applyOwnResponse(
            current.data.attendees,
            args.response,
            args.comment
          ));
        } catch (e: any) {
          throw new UserError(e.message);
        }

        const response = await calendar.events.patch({
          calendarId: args.calendarId,
          eventId: args.eventId,
          sendUpdates: args.sendUpdates,
          requestBody: { attendees },
        });

        const event = response.data;
        const own = (event.attendees ?? []).find((a) => a.self === true);
        return JSON.stringify(
          {
            success: true,
            id: event.id,
            summary: event.summary,
            start: event.start,
            you: selfEmail,
            responseStatus: own?.responseStatus,
            htmlLink: event.htmlLink,
            message: `Replied ${own?.responseStatus ?? args.response} to "${event.summary}".`,
          },
          null,
          2
        );
      } catch (error: any) {
        if (error instanceof UserError) throw error;
        log.error(`Error answering event: ${error.message || error}`);
        if (error.code === 404)
          throw new UserError(`Event not found: ${args.eventId} on calendar ${args.calendarId}.`);
        if (error.code === 403)
          throw new UserError('Permission denied. Confirm the calendar.events scope was granted.');
        if (error.code === 400)
          throw new UserError(`Calendar rejected the reply: ${error.message || 'Bad request'}.`);
        throw new UserError(`Failed to answer event: ${error.message || 'Unknown error'}`);
      }
    },
  });
}
