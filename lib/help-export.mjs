#!/usr/bin/env node
// Exporta el historial de #help (y los hilos que cuelgan de sus mensajes) a JSON, solo lectura:
// ningun POST/PATCH/DELETE. Sirve para auditar que cada pregunta o reporte tenga ticket o respuesta.
//
//   node lib/help-export.mjs [--days N] [--out help-export.json]
//
//   Env: DISCORD_TOKEN, DISCORD_GUILD_ID (mismos que server.yml). El canal se busca por nombre en server.json.
import { readFileSync, writeFileSync } from "node:fs";

const API = "https://discord.com/api/v10";
const arg = (name, def) => {
	const i = process.argv.indexOf(name);
	return i > 0 ? process.argv[i + 1] : def;
};
const days = Number(arg("--days", "0")); // 0 = todo el historial
const out = arg("--out", "help-export.json");
const { DISCORD_TOKEN: token, DISCORD_GUILD_ID: guild } = process.env;
if (!token || !guild) throw new Error("DISCORD_TOKEN and DISCORD_GUILD_ID are required");

const get = async (path) => {
	for (let attempt = 0; ; attempt++) {
		const res = await fetch(API + path, { headers: { Authorization: `Bot ${token}`, "User-Agent": "intake-bots help-export" } });
		if (res.status === 429 && attempt < 5) {
			const wait = Number((await res.json()).retry_after ?? 1);
			await new Promise((r) => setTimeout(r, Math.ceil(wait * 1000) + 100));
			continue;
		}
		if (!res.ok) throw new Error(`GET ${path} → ${res.status} ${(await res.text()).slice(0, 300)}`);
		return res.json();
	}
};

const since = days ? Date.now() - days * 86_400_000 : 0;
const slim = (m, channel) => ({
	id: m.id,
	channel,
	url: `https://discord.com/channels/${guild}/${channel}/${m.id}`,
	author: m.author.username,
	bot: !!m.author.bot,
	at: m.timestamp,
	content: m.content,
	attachments: (m.attachments ?? []).map((a) => a.url),
	reply_to: m.message_reference?.message_id ?? null,
	thread: m.thread?.id ?? null,
});

// Pagina hacia atras, 100 por pedido, hasta `since` o el principio del canal.
async function history(channel) {
	const all = [];
	for (let before = ""; ; ) {
		const page = await get(`/channels/${channel}/messages?limit=100${before}`);
		for (const m of page) if (Date.parse(m.timestamp) >= since) all.push(m);
		if (page.length < 100 || Date.parse(page.at(-1).timestamp) < since) break;
		before = `&before=${page.at(-1).id}`;
	}
	return all.reverse();
}

const spec = JSON.parse(readFileSync(new URL("../server.json", import.meta.url), "utf8"));
const idOf = (name) => JSON.stringify(spec).match(new RegExp(`"name":\\s*"${name}",\\s*"id":\\s*"(\\d+)"`))?.[1];
const names = arg("--channels", "help").split(",").filter(Boolean);
const forums = arg("--forums", "").split(",").filter(Boolean);
const messages = [];
const channels = {};
for (const name of names) {
	const id = idOf(name);
	if (!id) throw new Error(`channel "${name}" not found in server.json`);
	channels[name] = id;
	const top = (await history(id)).map((m) => slim(m, id));
	messages.push(...top);
	for (const m of top) if (m.thread) messages.push(...(await history(m.thread)).map((t) => slim(t, m.thread)));
}
const threads = [];
for (const name of forums) {
	const id = idOf(name);
	if (!id) throw new Error(`forum "${name}" not found in server.json`);
	channels[name] = id;
	const tags = new Map(((await get(`/channels/${id}`)).available_tags ?? []).map((t) => [t.id, t.name]));
	const active = (await get(`/guilds/${guild}/threads/active`)).threads.filter((t) => t.parent_id === id);
	const archived = (await get(`/channels/${id}/threads/archived/public?limit=100`)).threads ?? [];
	for (const t of [...active, ...archived]) {
		if (since && Date.parse(t.thread_metadata?.archive_timestamp ?? 0) < since && t.thread_metadata?.archived) continue;
		threads.push({ id: t.id, forum: name, name: t.name, archived: !!t.thread_metadata?.archived, locked: !!t.thread_metadata?.locked, tags: (t.applied_tags ?? []).map((x) => tags.get(x) ?? x), messages: (await history(t.id)).map((m) => slim(m, t.id)) });
	}
}
const dump = { guild, channels, exported_at: new Date().toISOString(), messages, threads };
writeFileSync(out, JSON.stringify(dump, null, 1));
if (process.argv.includes("--print")) console.log(JSON.stringify(dump));
console.log(`${names.join(", ")}: ${messages.length} messages; ${forums.join(", ")}: ${threads.length} threads → ${out}`);
