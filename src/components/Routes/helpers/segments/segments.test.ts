import { describe, expect, it } from "vitest";

import { parsePattern } from "@helpers/pathPattern";
import { buildConsumed, tryMatchSegments } from "./segments";

describe("buildConsumed", () => {
	it("Should build the root path When no segments are consumed", () => {
		expect(buildConsumed([], 0)).toBe("/");
	});

	it("Should build a prefix path from a segment count", () => {
		expect(buildConsumed(["users", "123", "settings"], 2)).toBe("/users/123");
	});

	it("Should build the full path When the count equals the segment length", () => {
		expect(buildConsumed(["users", "123"], 2)).toBe("/users/123");
	});

	it("Should preserve empty segments When rebuilding", () => {
		expect(buildConsumed(["users", "", "123", ""], 4)).toBe("/users//123/");
		expect(buildConsumed(["users", ""], 2)).toBe("/users/");
	});
});

describe("tryMatchSegments", () => {
	it("Should match a static pattern", () => {
		expect(tryMatchSegments(parsePattern("users"), ["users"])).toEqual({ params: {}, consumedCount: 1, staticCount: 1 });
	});

	it("Should capture dynamic params", () => {
		expect(tryMatchSegments(parsePattern("users/:id"), ["users", "123"])).toEqual({
			params: { id: "123" },
			consumedCount: 2,
			staticCount: 2,
		});
	});

	it("Should match a prefix and report the consumed count", () => {
		expect(tryMatchSegments(parsePattern("users/:id"), ["users", "123", "settings"])).toEqual({
			params: { id: "123" },
			consumedCount: 2,
			staticCount: 2,
		});
	});

	it("Should capture the wildcard as the remaining segments", () => {
		expect(tryMatchSegments(parsePattern("*"), ["a", "b", "c"])).toEqual({
			params: { "*": "a/b/c" },
			consumedCount: 3,
			staticCount: 0,
		});
	});

	it("Should capture the wildcard after a prefix", () => {
		expect(tryMatchSegments(parsePattern("docs/*"), ["docs", "api", "v2"])).toEqual({
			params: { "*": "api/v2" },
			consumedCount: 3,
			staticCount: 1,
		});
	});

	it("Should capture an empty wildcard When the pathname ends at the prefix", () => {
		expect(tryMatchSegments(parsePattern("docs/*"), ["docs"])).toEqual({
			params: { "*": "" },
			consumedCount: 1,
			staticCount: 1,
		});
	});

	it("Should not match When a wildcard is not the last segment", () => {
		expect(tryMatchSegments(parsePattern("users/*/settings"), ["users", "123", "settings"])).toBeNull();
	});

	it("Should not match When the pattern is longer than the pathname", () => {
		expect(tryMatchSegments(parsePattern("users/123/settings"), ["users", "123"])).toBeNull();
	});

	it("Should not match When static segments differ", () => {
		expect(tryMatchSegments(parsePattern("about"), ["users"])).toBeNull();
	});

	it("Should match an empty pattern without consuming segments", () => {
		expect(tryMatchSegments([], [])).toEqual({ params: {}, consumedCount: 0, staticCount: 0 });
	});

	it("Should decode a dynamic param that contains an encoded slash", () => {
		expect(tryMatchSegments(parsePattern("files/:name"), ["files", "a%2Fb"])).toEqual({
			params: { name: "a/b" },
			consumedCount: 2,
			staticCount: 2,
		});
	});

	it("Should decode a dynamic param with non-ASCII characters", () => {
		expect(tryMatchSegments(parsePattern(":slug"), ["ni%C3%B1o"])).toEqual({
			params: { slug: "niño" },
			consumedCount: 1,
			staticCount: 1,
		});
	});

	it("Should match a static literal against a percent-encoded pathname segment", () => {
		expect(tryMatchSegments(parsePattern("niño"), ["ni%C3%B1o"])).toEqual({
			params: {},
			consumedCount: 1,
			staticCount: 1,
		});
	});

	it("Should allow a dynamic param to capture an empty segment", () => {
		expect(tryMatchSegments(parsePattern("users/:id"), ["users", ""])).toEqual({
			params: { id: "" },
			consumedCount: 2,
			staticCount: 2,
		});
	});

	it("Should decode a splat per segment", () => {
		expect(tryMatchSegments(parsePattern("files/*"), ["files", "a%20b", "c"])).toEqual({
			params: { "*": "a b/c" },
			consumedCount: 3,
			staticCount: 1,
		});
	});
});
