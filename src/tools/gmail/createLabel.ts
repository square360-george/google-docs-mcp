import type { FastMCP } from 'fastmcp';
import { UserError } from 'fastmcp';
import { z } from 'zod';
import { getGmailClient } from '../../clients.js';

export function register(server: FastMCP) {
  server.addTool({
    name: 'createLabel',
    description:
      'Creates a Gmail label and returns its ID. Use a "/" in the name to nest under a parent (e.g. "_cowork/newsletters" creates the _cowork parent display automatically). Idempotent: if a label with the same name already exists, returns the existing label instead of erroring. Use the returned ID with batchModifyLabels or modifyMessageLabels.',
    parameters: z.strictObject({
      name: z
        .string()
        .min(1)
        .describe('Label name. Use "/" to nest, e.g. "_cowork/newsletters".'),
      messageListVisibility: z
        .enum(['show', 'hide'])
        .optional()
        .describe('Whether messages with this label show in the message list. Defaults to show.'),
      labelListVisibility: z
        .enum(['labelShow', 'labelShowIfUnread', 'labelHide'])
        .optional()
        .describe('Whether the label shows in the label list. Defaults to labelShow.'),
    }),
    execute: async (args, { log }) => {
      const gmail = await getGmailClient();
      log.info(`Creating Gmail label "${args.name}"`);

      try {
        const response = await gmail.users.labels.create({
          userId: 'me',
          requestBody: {
            name: args.name,
            messageListVisibility: args.messageListVisibility ?? 'show',
            labelListVisibility: args.labelListVisibility ?? 'labelShow',
          },
        });

        return JSON.stringify(
          {
            success: true,
            alreadyExisted: false,
            id: response.data.id,
            name: response.data.name,
            message: `Label "${args.name}" created.`,
          },
          null,
          2
        );
      } catch (error: any) {
        // 409 = a label with this name already exists. Return it so callers are idempotent.
        if (error.code === 409) {
          log.info(`Label "${args.name}" already exists; returning existing label.`);
          const existing = await gmail.users.labels.list({ userId: 'me' });
          const match = (existing.data.labels ?? []).find((l) => l.name === args.name);
          if (match) {
            return JSON.stringify(
              {
                success: true,
                alreadyExisted: true,
                id: match.id,
                name: match.name,
                message: `Label "${args.name}" already existed; returned the existing label.`,
              },
              null,
              2
            );
          }
        }
        log.error(`Error creating Gmail label: ${error.message || error}`);
        if (error.code === 403)
          throw new UserError('Permission denied. Confirm the gmail.modify scope was granted.');
        throw new UserError(`Failed to create label: ${error.message || 'Unknown error'}`);
      }
    },
  });
}
