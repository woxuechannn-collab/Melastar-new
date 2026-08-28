import { db, giveawaysTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import {
  Client,
  ButtonInteraction,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  TextChannel,
} from "discord.js";
import { logger } from "../lib/logger";

export const GIVEAWAY_BANNER =
  "https://cdn.discordapp.com/attachments/1522975140462330107/1538389525984837783/file_00000000d8008209bcbda7490f3ac983.png?ex=6a828064&is=6a812ee4&hm=7ae0bf2d3b41d35766379012d0310e64efeee23ce609e976499dfdcc017b51d7&";
export const WINNER_BANNER =
  "https://cdn.discordapp.com/attachments/1522975140462330107/1538389539175931944/file_000000005c208206bcd11fedfc6b9400.png?ex=6a828068&is=6a812ee8&hm=00d832cf2fa9a0f1c2dae13776746bf81bcf5b5a4a4d51f88d530ad927293367&";

const EMOJI = {
  box: { name: "Box", id: "1538363904412094495" },
  winner: { name: "Winner", id: "1538363840029397012" },
  happy: { name: "Happy", id: "1538363773767647252" },
  time: { name: "Time", id: "1538363703173451786" },
  entries: { name: "Entries", id: "1538388843726639115" },
  no: { name: "No", id: "1538765894790942841" },
} as const;

interface ActiveGiveaway {
  prize: string;
  endsAt: Date;
  hostTag: string;
  winnersCount: number;
  channelId: string;
}

export const activeGiveaways = new Map<string, ActiveGiveaway>();

export function buildContainer(
  banner: string,
  lines: string[],
  buttons: ActionRowBuilder<ButtonBuilder>,
): ContainerBuilder {
  return new ContainerBuilder()
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(banner)),
    )
    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.join("\n")))
    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small))
    .addActionRowComponents(buttons);
}

export function makeButtons(
  entries: number,
  ended = false,
): ActionRowBuilder<ButtonBuilder> {
  const joinBtn = new ButtonBuilder()
    .setCustomId(ended ? "giveaway_join_ended" : "giveaway_join")
    .setLabel(ended ? "Ended" : "Enter")
    .setEmoji(EMOJI.happy)
    .setStyle(ended ? ButtonStyle.Secondary : ButtonStyle.Success)
    .setDisabled(ended);
  const countBtn = new ButtonBuilder()
    .setCustomId("giveaway_list")
    .setLabel(`${entries} entries`)
    .setEmoji(EMOJI.entries)
    .setStyle(ButtonStyle.Secondary)
    .setDisabled(false);
  return new ActionRowBuilder<ButtonBuilder>().addComponents(joinBtn, countBtn);
}

export async function handleListButton(interaction: ButtonInteraction) {
  const messageId = interaction.message.id;

  const [dbRow] = await db
    .select()
    .from(giveawaysTable)
    .where(eq(giveawaysTable.messageId, messageId));

  if (!dbRow) {
    await interaction.reply({
      content: "<:No:1538765894790942841> Giveaway not found.",
      ephemeral: true,
    });
    return;
  }

  const participants = dbRow.participants;

  if (participants.length === 0) {
    await interaction.reply({ content: "**No one has entered yet!**", ephemeral: true });
    return;
  }

  const mentions = participants.map((id, i) => `${i + 1}. <@${id}>`).join("\n");

  const chunks: string[] = [];
  const lines = mentions.split("\n");
  let current = `**Participants (${participants.length}):**\n`;
  for (const line of lines) {
    if ((current + "\n" + line).length > 1900) {
      chunks.push(current);
      current = line;
    } else {
      current += (current === "" ? "" : "\n") + line;
    }
  }
  if (current) chunks.push(current);

  await interaction.reply({ content: chunks[0], ephemeral: true });
  for (let i = 1; i < chunks.length; i++) {
    await interaction.followUp({ content: chunks[i], ephemeral: true });
  }
}

export async function handleJoinButton(interaction: ButtonInteraction) {
  const messageId = interaction.message.id;
  const giveaway = activeGiveaways.get(messageId);

  if (!giveaway) {
    await interaction.reply({
      content: "<:No:1538765894790942841> This giveaway is no longer active.",
      ephemeral: true,
    });
    return;
  }

  await interaction.deferUpdate();

  const userId = interaction.user.id;

  const [dbRow] = await db
    .select()
    .from(giveawaysTable)
    .where(eq(giveawaysTable.messageId, messageId));

  if (!dbRow || dbRow.ended) {
    await interaction.followUp({
      content: "<:No:1538765894790942841> This giveaway has already ended.",
      ephemeral: true,
    });
    return;
  }

  let newParticipants: string[];
  let joined: boolean;

  if (dbRow.participants.includes(userId)) {
    newParticipants = dbRow.participants.filter((id) => id !== userId);
    joined = false;
  } else {
    newParticipants = [...dbRow.participants, userId];
    joined = true;
  }

  await db
    .update(giveawaysTable)
    .set({ participants: newParticipants })
    .where(eq(giveawaysTable.messageId, messageId));

  await interaction.followUp({
    content: joined
      ? "<:Happy:1538363773767647252> You have entered the giveaway! Good luck!"
      : "<:No:1538765894790942841> You have left the giveaway.",
    ephemeral: true,
  });

  const endsAtUnix = Math.floor(giveaway.endsAt.getTime() / 1000);
  const activeLines = [
    `## <:Happy:1538363773767647252> GIVEAWAY`,
    ``,
    `> <:Box:1538363904412094495> **Prize:** \`${giveaway.prize}\``,
    `> <:Winner:1538363840029397012> **Winners:** \`${giveaway.winnersCount}\``,
    `> <:Time:1538363703173451786> **Ends:** <t:${endsAtUnix}:R> (<t:${endsAtUnix}:f>)`,
    `> <:Note:1539084120359960627> **How to enter:** Click the <:Happy:1538363773767647252> button below!`,
    ``,
    `-# Hosted by ${giveaway.hostTag}`,
  ];

  await interaction.message.edit({
    components: [buildContainer(GIVEAWAY_BANNER, activeLines, makeButtons(newParticipants.length))],
    flags: MessageFlags.IsComponentsV2,
  });
}

async function finalizeGiveaway(
  client: Client,
  messageId: string,
  channelId: string,
  prize: string,
  endsAtUnix: number,
  hostTag: string,
  winnersCount: number,
  participants: string[],
) {
  activeGiveaways.delete(messageId);

  const endRow = makeButtons(participants.length, true);

  try {
    const channel = await client.channels.fetch(channelId);
    if (!(channel instanceof TextChannel)) return;
    const message = await channel.messages.fetch(messageId);

    let winnerIds: string[] = [];

    if (participants.length === 0) {
      const endedLines = [
        `## <:Happy:1538363773767647252> GIVEAWAY ENDED`,
        ``,
        `> <:Box:1538363904412094495> **Prize:** \`${prize}\``,
        `> <:No:1538765894790942841> **No one entered the giveaway!**`,
        `> <:Time:1538363703173451786> **Ended:** <t:${endsAtUnix}:f>`,
        ``,
        `-# Hosted by ${hostTag}`,
      ];
      await message.edit({
        components: [buildContainer(WINNER_BANNER, endedLines, endRow)],
        flags: MessageFlags.IsComponentsV2,
      });
    } else {
      const shuffled = [...participants].sort(() => Math.random() - 0.5);
      winnerIds = shuffled.slice(0, Math.min(winnersCount, shuffled.length));
      const winnerMentions = winnerIds.map((id) => `<@${id}>`).join(", ");

      const endedLines = [
        `## <:Happy:1538363773767647252> GIVEAWAY ENDED`,
        ``,
        `> <:Box:1538363904412094495> **Prize:** \`${prize}\``,
        `> <:Winner:1538363840029397012> **Winner(s):** ${winnerMentions}`,
        `> <:Time:1538363703173451786> **Ended:** <t:${endsAtUnix}:f>`,
        ``,
        `-# Hosted by ${hostTag}`,
      ];
      await message.edit({
        components: [buildContainer(WINNER_BANNER, endedLines, endRow)],
        flags: MessageFlags.IsComponentsV2,
      });
      await channel.send({
        content: `<:Happy:1538363773767647252> Congratulations ${winnerMentions}! You won **\`${prize}\`**!`,
      });
    }

    await db
      .update(giveawaysTable)
      .set({ ended: true, winnerIds })
      .where(eq(giveawaysTable.messageId, messageId));
  } catch (err) {
    logger.error({ err, messageId }, "Failed to finalize giveaway");
  }
}

export function startCollector(
  client: Client,
  messageId: string,
  channelId: string,
  prize: string,
  endsAt: Date,
  hostTag: string,
  winnersCount: number,
) {
  activeGiveaways.set(messageId, { prize, endsAt, hostTag, winnersCount, channelId });

  const msLeft = endsAt.getTime() - Date.now();

  if (msLeft <= 0) {
    db.select()
      .from(giveawaysTable)
      .where(eq(giveawaysTable.messageId, messageId))
      .then(([row]) => {
        if (row && !row.ended) {
          finalizeGiveaway(
            client,
            messageId,
            channelId,
            prize,
            Math.floor(endsAt.getTime() / 1000),
            hostTag,
            winnersCount,
            row.participants,
          );
        }
      });
    return;
  }

  setTimeout(async () => {
    const [row] = await db
      .select()
      .from(giveawaysTable)
      .where(eq(giveawaysTable.messageId, messageId));
    await finalizeGiveaway(
      client,
      messageId,
      channelId,
      prize,
      Math.floor(endsAt.getTime() / 1000),
      hostTag,
      winnersCount,
      row?.participants ?? [],
    );
  }, msLeft);
}

export async function recoverGiveaways(client: Client) {
  const active = await db
    .select()
    .from(giveawaysTable)
    .where(eq(giveawaysTable.ended, false));

  if (active.length === 0) {
    logger.info("No active giveaways to recover");
    return;
  }

  logger.info({ count: active.length }, "Recovering active giveaways");

  for (const g of active) {
    startCollector(client, g.messageId, g.channelId, g.prize, g.endsAt, g.hostTag, g.winnersCount);

    try {
      const channel = await client.channels.fetch(g.channelId);
      if (!(channel instanceof TextChannel)) continue;

      const message = await channel.messages.fetch(g.messageId);
      const endsAtUnix = Math.floor(g.endsAt.getTime() / 1000);
      const activeLines = [
        `## <:Happy:1538363773767647252> GIVEAWAY`,
        ``,
        `> <:Box:1538363904412094495> **Prize:** \`${g.prize}\``,
        `> <:Winner:1538363840029397012> **Winners:** \`${g.winnersCount}\``,
        `> <:Time:1538363703173451786> **Ends:** <t:${endsAtUnix}:R> (<t:${endsAtUnix}:f>)`,
        `> <:Note:1539084120359960627> **How to enter:** Click the <:Happy:1538363773767647252> button below!`,
        ``,
        `-# Hosted by ${g.hostTag}`,
      ];

      await message.edit({
        components: [buildContainer(GIVEAWAY_BANNER, activeLines, makeButtons(g.participants.length))],
        flags: MessageFlags.IsComponentsV2,
      });
    } catch (err) {
      logger.warn({ err, messageId: g.messageId }, "Could not refresh recovered giveaway message");
    }
  }
}
