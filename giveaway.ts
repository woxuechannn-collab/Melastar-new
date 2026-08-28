import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  MessageFlags,
} from "discord.js";
import { hasAllowedRole, replyNoPermission } from "../utils/permissions";
import {
  buildContainer,
  GIVEAWAY_BANNER,
  startCollector,
  makeButtons,
} from "../giveaway-service";
import { db, giveawaysTable } from "@workspace/db";

export const data = new SlashCommandBuilder()
  .setName("giveaway")
  .setDescription("Create a giveaway")
  .setDefaultMemberPermissions(0)
  .addStringOption((opt) =>
    opt.setName("prize").setDescription("The giveaway prize").setRequired(true),
  )
  .addStringOption((opt) =>
    opt
      .setName("duration")
      .setDescription(
        "Duration of the giveaway. e.g. 10m (minutes), 2h (hours), 3d (days). Max 7d.",
      )
      .setRequired(true),
  )
  .addIntegerOption((opt) =>
    opt
      .setName("winners")
      .setDescription("Number of winners (default: 1)")
      .setMinValue(1)
      .setMaxValue(20),
  );

const MAX_MINUTES = 7 * 24 * 60;

function parseDuration(input: string): number | null {
  const match = input.trim().toLowerCase().match(/^(\d+)(m|h|d)$/);
  if (!match) return null;
  const value = parseInt(match[1]!, 10);
  const unit = match[2]!;
  let minutes: number;
  if (unit === "m") minutes = value;
  else if (unit === "h") minutes = value * 60;
  else minutes = value * 24 * 60;
  if (minutes < 1 || minutes > MAX_MINUTES) return null;
  return minutes;
}

export async function execute(interaction: ChatInputCommandInteraction) {
  if (!(await hasAllowedRole(interaction))) {
    await replyNoPermission(interaction);
    return;
  }

  const prize = interaction.options.getString("prize", true);
  const durationRaw = interaction.options.getString("duration", true);
  const durationMinutes = parseDuration(durationRaw);

  if (durationMinutes === null) {
    await interaction.reply({
      content:
        "<:No:1538765894790942841> Invalid duration!\n\nUse the format: `10m` (minutes), `2h` (hours), `3d` (days).\nMaximum is **7d** (7 days).",
      ephemeral: true,
    });
    return;
  }

  const winners = interaction.options.getInteger("winners") ?? 1;
  const endsAt = new Date(Date.now() + durationMinutes * 60 * 1000);
  const endsAtUnix = Math.floor(endsAt.getTime() / 1000);
  const hostTag = interaction.user.tag;

  const activeLines = [
    `## <:Happy:1538363773767647252> GIVEAWAY`,
    ``,
    `> <:Box:1538363904412094495> **Prize:** \`${prize}\``,
    `> <:Winner:1538363840029397012> **Winners:** \`${winners}\``,
    `> <:Time:1538363703173451786> **Ends:** <t:${endsAtUnix}:R> (<t:${endsAtUnix}:f>)`,
    `> <:Note:1539084120359960627> **How to enter:** Click the <:Happy:1538363773767647252> button below!`,
    ``,
    `-# Hosted by ${hostTag}`,
  ];

  const row = makeButtons(0);
  const container = buildContainer(GIVEAWAY_BANNER, activeLines, row);

  const message = await interaction.reply({
    components: [container],
    flags: MessageFlags.IsComponentsV2,
    fetchReply: true,
  });

  await db.insert(giveawaysTable).values({
    messageId: message.id,
    channelId: interaction.channelId,
    guildId: interaction.guildId!,
    prize,
    winnersCount: winners,
    endsAt,
    hostTag,
  });

  startCollector(
    interaction.client,
    message.id,
    interaction.channelId,
    prize,
    endsAt,
    hostTag,
    winners,
  );
}
