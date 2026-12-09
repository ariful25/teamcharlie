// Pure: turns what an admin pastes into a Discord destination for one team.
// Run `npm run test:discord` after touching it.
//
// Two kinds, because two kinds of company use the app:
// - A channel (link or ID): posted by the company's Discord bot, which keeps
//   the clickable "Complete" buttons. The bot must be allowed in the channel.
// - A webhook URL: for companies without a bot. Text only.

export type DiscordDestination = { kind: "channel"; channelId: string } | { kind: "webhook"; url: string };

const SNOWFLAKE = /^\d{17,20}$/;
const CHANNEL_LINK = /^https:\/\/(?:www\.|canary\.|ptb\.)?discord(?:app)?\.com\/channels\/(\d{17,20}|@me)\/(\d{17,20})\/?(?:\d{17,20}\/?)?$/;
const WEBHOOK = /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api(?:\/v\d+)?\/webhooks\/\d{17,20}\/[\w-]{20,}\/?$/;

export function parseDiscordDestination(input: string): DiscordDestination | { error: string } {
  const value = input.trim();
  if (!value) return { error: "Paste a Discord channel link or a webhook link." };
  if (SNOWFLAKE.test(value)) return { kind: "channel", channelId: value };
  const link = value.match(CHANNEL_LINK);
  if (link) return { kind: "channel", channelId: link[2] };
  if (WEBHOOK.test(value)) return { kind: "webhook", url: value.replace(/\/$/, "") };
  return {
    error: "That isn't a Discord channel link or webhook link. In Discord, right-click the channel and pick Copy Link, or copy a webhook URL from the channel's Integrations.",
  };
}

/** What the settings page may show about a saved destination. Never the
 *  webhook URL itself: it works like a password. */
export function describeDestination(d: { discordChannelId: string | null; hasWebhook: boolean }): string | null {
  if (d.discordChannelId) return `Channel ${d.discordChannelId} (via the bot)`;
  if (d.hasWebhook) return "Webhook";
  return null;
}
