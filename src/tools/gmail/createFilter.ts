import type { FastMCP } from 'fastmcp';
import { UserError } from 'fastmcp';
import { z } from 'zod';
import { getGmailClient } from '../../clients.js';

export function register(server: FastMCP) {
  server.addTool({
    name: 'createFilter',
    description:
      'Creates a go-forward Gmail filter: matching NEW mail is auto-acted on (e.g. skip the inbox and apply a label). The durable companion to a one-time batch sweep — batchModifyLabels cleans what is already there, a filter keeps it clean. Common recipe to "unsubscribe in practice" without unsubscribing: criteria.from = a sender, action.removeLabelIds = ["INBOX"] (skip inbox), action.addLabelIds = a bucket label. Requires the gmail.settings.basic scope (a re-auth beyond gmail.modify); if it returns a permission error, the profile must be re-consented with that scope added.',
    parameters: z
      .strictObject({
        criteria: z
          .strictObject({
            from: z.string().optional().describe('Match the From address/domain (e.g. "news@x.com").'),
            to: z.string().optional().describe('Match the To address.'),
            subject: z.string().optional().describe('Match words in the subject.'),
            query: z
              .string()
              .optional()
              .describe('Raw Gmail search query, same syntax as the search box (e.g. "list:*").'),
            hasAttachment: z.boolean().optional().describe('Match only messages with attachments.'),
          })
          .refine((c) => Object.values(c).some((v) => v !== undefined), {
            message: 'Provide at least one criteria field (from, to, subject, query, or hasAttachment).',
          }),
        action: z
          .strictObject({
            addLabelIds: z
              .array(z.string())
              .optional()
              .describe('Label IDs to apply to matching mail (from createLabel/listLabels).'),
            removeLabelIds: z
              .array(z.string())
              .optional()
              .describe(
                'Label IDs to remove. ["INBOX"] = skip the inbox (archive on arrival); ["UNREAD"] = mark read.'
              ),
          })
          .refine(
            (a) =>
              (a.addLabelIds && a.addLabelIds.length > 0) ||
              (a.removeLabelIds && a.removeLabelIds.length > 0),
            { message: 'Provide at least one of action.addLabelIds or action.removeLabelIds.' }
          ),
      }),
    execute: async (args, { log }) => {
      const gmail = await getGmailClient();
      log.info(
        `Creating Gmail filter (criteria=${JSON.stringify(args.criteria)}, action=${JSON.stringify(
          args.action
        )})`
      );

      try {
        const response = await gmail.users.settings.filters.create({
          userId: 'me',
          requestBody: {
            criteria: {
              from: args.criteria.from,
              to: args.criteria.to,
              subject: args.criteria.subject,
              query: args.criteria.query,
              hasAttachment: args.criteria.hasAttachment,
            },
            action: {
              addLabelIds: args.action.addLabelIds,
              removeLabelIds: args.action.removeLabelIds,
            },
          },
        });

        return JSON.stringify(
          {
            success: true,
            id: response.data.id,
            criteria: response.data.criteria,
            action: response.data.action,
            message: 'Filter created. It applies to mail received from now on, not existing mail.',
          },
          null,
          2
        );
      } catch (error: any) {
        log.error(`Error creating Gmail filter: ${error.message || error}`);
        if (error.code === 403)
          throw new UserError(
            'Permission denied. createFilter needs the gmail.settings.basic scope — re-consent the profile with that scope added (it is beyond the gmail.modify scope the other Gmail tools use).'
          );
        if (error.code === 400)
          throw new UserError(
            `Gmail rejected the filter: ${error.message || 'Bad request'}. Check label IDs (use listLabels) and criteria.`
          );
        throw new UserError(`Failed to create filter: ${error.message || 'Unknown error'}`);
      }
    },
  });
}
