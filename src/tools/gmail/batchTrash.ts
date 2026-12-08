import type { FastMCP } from 'fastmcp';
import { UserError } from 'fastmcp';
import { z } from 'zod';
import { getGmailClient } from '../../clients.js';

const MAX_IDS = 1000;

export function register(server: FastMCP) {
  server.addTool({
    name: 'batchTrash',
    description:
      'Moves many Gmail messages to Trash in a single call (up to 1000 IDs). The bulk equivalent of trashMessage — same as selecting messages and clicking Delete. Reversible: messages stay in Trash for 30 days and can be restored by removing the TRASH label. This is NOT a permanent delete (no permanent batch-delete is exposed by design — empty the Trash from the Gmail UI if you truly want messages gone). For more than 1000 messages, call repeatedly.',
    parameters: z.strictObject({
      messageIds: z
        .array(z.string())
        .min(1)
        .max(MAX_IDS)
        .describe(`Gmail message IDs to move to Trash (1–${MAX_IDS} per call).`),
    }),
    execute: async (args, { log }) => {
      const gmail = await getGmailClient();
      log.info(`Batch-trashing ${args.messageIds.length} messages`);

      try {
        // Adding the TRASH label moves messages to Trash (reversible), and clearing
        // INBOX/UNREAD keeps the inbox count honest. batchModify returns 204.
        await gmail.users.messages.batchModify({
          userId: 'me',
          requestBody: {
            ids: args.messageIds,
            addLabelIds: ['TRASH'],
            removeLabelIds: ['INBOX', 'UNREAD'],
          },
        });

        return JSON.stringify(
          {
            success: true,
            trashed: args.messageIds.length,
            message: `${args.messageIds.length} message(s) moved to Trash. Recoverable from the Trash folder for 30 days.`,
          },
          null,
          2
        );
      } catch (error: any) {
        log.error(`Error in batchTrash: ${error.message || error}`);
        if (error.code === 400)
          throw new UserError(
            `Gmail rejected the batch: ${error.message || 'Bad request'}. Verify the message IDs are valid.`
          );
        if (error.code === 403)
          throw new UserError('Permission denied. Confirm the gmail.modify scope was granted.');
        throw new UserError(`Failed to batch-trash messages: ${error.message || 'Unknown error'}`);
      }
    },
  });
}
