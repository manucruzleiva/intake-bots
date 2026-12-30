import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { summaryBlocks, leadPhrase, firstSentence, curatedBody, buttonRows, changelogUrl } from "./announce.mjs";

const section = [
	"Tagline of the release. 🧺",
	"",
	"### Re-rolls",
	"",
	"- **A fix** with a long",
	"  explanation over two lines.",
	"",
	"> **Existing worlds:** a server that changed the old setting (`oldKey`)",
	"> loses that value. It is ignored on load.",
	"",
	"### Tables",
	"",
	"- **Light** works live.",
	"",
].join("\n");

test("a blockquote split over two lines is one quoted line, with no stray marker inside", () => {
	const blocks = summaryBlocks(section);
	assert.equal(blocks[0].head, "Tagline of the release. 🧺");
	const reroll = blocks.find((b) => b.head === "### Re-rolls");
	assert.deepEqual(reroll.items, [
		"- A fix",
		"> **Existing worlds:** a server that changed the old setting (`oldKey`) loses that value.",
	]);
	for (const b of blocks) for (const item of b.items) assert.ok(!item.slice(1).includes(" > "), item);
});

test("a quote right after a bullet is its own item, not the bullet's continuation", () => {
	const blocks = summaryBlocks("### Baskets\n- **Alpha basket** fits Expert only.\n> **Existing worlds:** an old basket stays.\n");
	assert.deepEqual(blocks[0].items, ["- Alpha basket", "> **Existing worlds:** an old basket stays."]);
});

test("a quote never becomes the tagline", () => {
	const blocks = summaryBlocks("> **Note:** read this first.\n\n### Fixed\n- **Bug** gone.\n");
	assert.equal(blocks[0].head, null);
	assert.deepEqual(blocks[0].items, ["> **Note:** read this first."]);
});

test("leadPhrase keeps the bold lead, firstSentence keeps the sentence", () => {
	assert.equal(leadPhrase("**Light** works live. More."), "Light");
	assert.equal(firstSentence("**Light** works live. More."), "**Light** works live.");
	assert.equal(leadPhrase("Plain text here. More."), "Plain text here.");
});

test("curatedBody reads the player text of a version, else null", () => {
	assert.match(curatedBody("routes", "2.0.255"), /^The first full Routes 2\.0 release/);
	assert.equal(curatedBody("routes", "0.0.0"), null);
});

test("every curated announcement fits the embed", async () => {
	const { readdirSync } = await import("node:fs");
	const dir = new URL("../announcements/", import.meta.url);
	for (const project of readdirSync(dir)) {
		for (const file of readdirSync(new URL(`${project}/`, dir))) {
			assert.ok(curatedBody(project, file.replace(/\.md$/, "")), `${project}/${file}`);
		}
	}
});

test("every mod in projects.json has an announce block", () => {
	const projects = JSON.parse(readFileSync(new URL("../projects.json", import.meta.url), "utf8"));
	const missing = projects.filter((p) => p.tag && !p.app && !p.announce).map((p) => p.dir);
	assert.deepEqual(missing, []);
});

test("a delisted store gets no button and no changelog link", () => {
	const links = { modrinth: "https://modrinth.com/mod/x", curseforge: "https://www.curseforge.com/minecraft/mc-mods/x" };
	const urls = (opts) => buttonRows(links, opts).flatMap((r) => r.components).map((b) => b.url);
	assert.deepEqual(urls({}), [links.modrinth, links.curseforge]);
	assert.deepEqual(urls({ delisted: ["modrinth"] }), [links.curseforge]);
	assert.equal(changelogUrl(links, "https://example.com/r", ["modrinth"]), `${links.curseforge}/files/all`);
	assert.equal(changelogUrl({ modrinth: links.modrinth }, "https://example.com/r", ["modrinth"]), "https://example.com/r");
});

test("no release card links to Modrinth", () => {
	const projects = JSON.parse(readFileSync(new URL("../projects.json", import.meta.url), "utf8"));
	for (const { dir, announce } of projects.filter((p) => p.announce)) {
		const cards = JSON.stringify([buttonRows(announce.links, announce), changelogUrl(announce.links, "", announce.delisted)]);
		assert.ok(!cards.includes("modrinth.com"), dir);
	}
});
