import { ChatInputCommandInteraction } from "discord.js";

const ALLOWED_ROLE_IDS = [
  "1521056744774701179",
  "1519948312885858395",
  "1519949106712285236",
];

export async function hasAllowedRole(
  interaction: ChatInputCommandInteraction,
): Promise<boolean> {
  const member = interaction.member;
  if (!member) return false;

  const roles =
    typeof member.roles === "object" && "cache" in member.roles
      ? [...member.roles.cache.keys()]
      : (member.roles as string[]);

  return ALLOWED_ROLE_IDS.some((id) => roles.includes(id));
}

export async function replyNoPermission(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  await interaction.reply({
    content: "<:No:1538765894790942841> Bạn không có quyền sử dụng lệnh này.",
    ephemeral: true,
  });
}
