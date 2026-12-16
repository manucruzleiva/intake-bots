// node --test lib/releases.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { releasedIn, sectionsSince } from "./releases.mjs";

test("releasedIn finds the released section naming the issue, never Unreleased", () => {
	const log = "# Changelog\n\n## [Unreleased]\n- Fix (#9)\n\n## [2.1.0] - 2026-11-01\n- Fix (#7)\n\n## [2.0.0]\n- Old (#3)\n";
	assert.equal(releasedIn(log, 7), "2.1.0");
	assert.equal(releasedIn(log, 3), "2.0.0");
	assert.equal(releasedIn(log, 9), null);
	assert.equal(releasedIn(log, 70), null);
});

test("sectionsSince takes every section above the previous release, Unreleased included", () => {
	const log = "# Changelog\n\n## [Unreleased]\n- New (#9)\n\n## [2.1.0]\n- Fix (#7)\n\n## [2.0.5]\n- Fix (#5)\n\n## [2.0.0]\n- Old (#3)\n";
	const s = sectionsSince(log, "2.0.0");
	assert.equal(s.version, "2.1.0");
	for (const n of ["#9", "#7", "#5"]) assert.ok(s.body.includes(n));
	assert.ok(!s.body.includes("#3"));
});

test("sectionsSince falls back to the top section when the previous release is not in the file", () => {
	const log = "## [2.1.0]\n- Fix (#7)\n\n## [2.0.5]\n- Fix (#5)\n";
	const s = sectionsSince(log, "1.9.0");
	assert.ok(s.body.includes("#7"));
	assert.ok(!s.body.includes("#5"));
	assert.equal(sectionsSince(log, undefined).body.includes("#5"), false);
});
