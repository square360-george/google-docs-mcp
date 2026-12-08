import type { FastMCP } from 'fastmcp';
import { UserError } from 'fastmcp';
import { z } from 'zod';
import { getGmailClient } from '../../clients.js';

const MAX_IDS = 1000;

export function register(server: FastMCP) {
  server.addTool({
    name: 'batchModifyLabels',
    description:
      'Adds and/or removes labels across many Gmail messages in a single call (up to 1000 IDs). The bulk equivalent of modifyMessageLabels — use it to archive (remove INBOX), mark read (remove UNREAD), or apply a custom label to a whole result set at once. Gather IDs with listMessages. Reversible: re-run with the labels swapped. For more than 1000 messages, call repeatedly with successive batches. Does not delete anything — use batchTrash for that.',
    parameters: z
      .strictObject({
        messageIds: z
          .array(z.string())
          .min(1)
          .max(MAX_IDS)
          .describe(`Gmail message IDs to modify (1–${MAX_IDS} per call).`),
        addLabelIds: z
          .array(z.string())
          .optional()
          .describe('Label IDs to add (e.g. a custom label ID from createLabel/listLabels).'),
        removeLabelIds: z
          .array(z.string())
          .optional()
          .describe('Label IDs to remove (e.g. ["INBOX"] to archive, ["UNREAD"] to mark read).'),
      })
      .refine(
        (v) =>
          (v.addLabelIds && v.addLabelIds.length > 0) ||
          (v.removeLabelIds && v.removeLabelIds.length > 0),
        { message: 'Provide at least one of addLabelIds or removeLabelIds.' }
      ),
    execute: async (args, { log }) => {
      const gmail = await getGmailClient();
      log.info(
        `Batch-modifying ${args.messageIds.length} messages (add=${
          args.addLabelIds?.join(',') ?? 'none'
        }, remove=${args.removeLabelIds?.join(',') ?? 'none'})`
      );

      try {
        // batchModify returns 204 No Content on success — nothing to read back.
        await gmail.users.messages.batchModify({
          userId: 'me',
          requestBody: {
            ids: args.messageIds,
            addLabelIds: args.addLabelIds,
            removeLabelIds: args.removeLabelIds,
          },
        });

        return JSON.stringify(
          {
            success: true,
            modified: args.messageIds.length,
            added: args.addLabelIds ?? [],
            removed: args.removeLabelIds ?? [],
            message: `Labels updated on ${args.messageIds.length} message(s).`,
          },
          null,
          2
        );
      } catch (error: any) {
        log.error(`Error in batchModifyLabels: ${error.message || error}`);
        if (error.code === 400)
          throw new UserError(
            `Gmail rejected the batch: ${error.message || 'Bad request'}. Check label IDs (use listLabels) — some system labels cannot be applied manually, and message IDs must be valid.`
          );
        if (error.code === 403)
          throw new UserError('Permission denied. Confirm the gmail.modify scope was granted.');
        throw new UserError(`Failed to batch-modify labels: ${error.message || 'Unknown error'}`);
      }
    },
  });
}
