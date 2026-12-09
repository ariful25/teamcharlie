// Tests for lib/discord-destination.ts: run with `npm run test:discord`.

import assert from "node:assert/strict";
import { parseDiscordDestination } from "../lib/discord-destination";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

const CH = "1234567890123456789";
const GUILD = "9876543210987654321";
const HOOK = `https://discord.com/api/webhooks/${CH}/AbCdEfGhIjKlMnOpQrStUvWxYz_0123-456789`;

test("a copied channel link becomes the channel ID", () => {
  assert.deepEqual(parseDiscordDestination(`https://discord.com/channels/${GUILD}/${CH}`), { kind: "channel", channelId: CH });
  assert.deepEqual(parseDiscordDestination(`  https://ptb.discord.com/channels/${GUILD}/${CH}/  `), { kind: "channel", channelId: CH });
  assert.deepEqual(parseDiscordDestination(`https://discordapp.com/channels/${GUILD}/${CH}`), { kind: "channel", channelId: CH });
});

test("a message link points at its channel, not the message", () => {
  assert.deepEqual(parseDiscordDestination(`https://discord.com/channels/${GUILD}/${CH}/1111111111111111111`), { kind: "channel", channelId: CH });
});

test("a bare channel ID is accepted", () => {
  assert.deepEqual(parseDiscordDestination(CH), { kind: "channel", channelId: CH });
});

test("a webhook URL is accepted as a webhook", () => {
  assert.deepEqual(parseDiscordDestination(HOOK), { kind: "webhook", url: HOOK });
  assert.deepEqual(parseDiscordDestination(`${HOOK}/`), { kind: "webhook", url: HOOK });
});

test("anything else is refused, so the server never posts to another host", () => {
  for (const bad of [
    "",
    "general",
    "#bravo-ops",
    "https://evil.example.com/api/webhooks/1/abc",
    `https://discord.com.evil.example/channels/${GUILD}/${CH}`,
    `http://discord.com/api/webhooks/${CH}/AbCdEfGhIjKlMnOpQrStUvWxYz`,
    `https://discord.com/api/webhooks/${CH}`,
    "12345",
  ]) {
    assert.ok("error" in parseDiscordDestination(bad), `should refuse: ${bad}`);
  }
});

console.log(`\n${passed} passed`);
