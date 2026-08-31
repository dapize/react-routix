import { describe, expect, it } from "vitest";

import { decodePathParam, encodePathname, encodePathParam, joinSegments, parsePattern, splitPathname } from "./pathPattern";

describe("parsePattern", () => {
	it("Should parse a static segment", () => {
		expect(parsePattern("users")).toEqual([{ type: "static", value: "users" }]);
	});

	it("Should parse a dynamic segment", () => {
		expect(parsePattern(":id")).toEqual([{ type: "dynamic", value: "id" }]);
	});

	it("Should parse a wildcard segment", () => {
		expect(parsePattern("*")).toEqual([{ type: "wildcard", value: "*" }]);
	});

	it("Should parse mixed segment types", () => {
		expect(parsePattern("users/:id/posts/*")).toEqual([
			{ type: "static", value: "users" },
			{ type: "dynamic", value: "id" },
			{ type: "static", value: "posts" },
			{ type: "wildcard", value: "*" },
		]);
	});

	it("Should return an empty array When the path is empty", () => {
		expect(parsePattern("")).toEqual([]);
	});

	it("Should ignore empty segments from slashes", () => {
		expect(parsePattern("/users//123/")).toEqual([
			{ type: "static", value: "users" },
			{ type: "static", value: "123" },
		]);
	});
});

describe("encodePathParam", () => {
	it("Should encode characters that would change the URL structure", () => {
		expect(encodePathParam("a b?c#d%e")).toBe("a%20b%3Fc%23d%25e");
		expect(encodePathParam("café…")).toBe("caf%C3%A9%E2%80%A6");
	});

	it("Should encode a slash", () => {
		expect(encodePathParam("a/b")).toBe("a%2Fb");
	});

	it("Should preserve characters RFC 3986 allows literally in a path segment", () => {
		expect(encodePathParam("$&+,;=:@")).toBe("$&+,;=:@");
	});
});

describe("decodePathParam", () => {
	it("Should decode valid percent-encoded sequences", () => {
		expect(decodePathParam("ni%C3%B1o")).toBe("niño");
	});

	it("Should decode a percent-encoded slash", () => {
		expect(decodePathParam("a%2Fb")).toBe("a/b");
	});

	it("Should leave malformed sequences as-is", () => {
		expect(decodePathParam("50%")).toBe("50%");
	});
});

describe("splitPathname", () => {
	it("Should return no segments for the root and empty pathname", () => {
		expect(splitPathname("/")).toEqual([]);
		expect(splitPathname("")).toEqual([]);
	});

	it("Should drop a single leading slash", () => {
		expect(splitPathname("/a/b")).toEqual(["a", "b"]);
	});

	it("Should preserve repeated slashes", () => {
		expect(splitPathname("/a//b")).toEqual(["a", "", "b"]);
	});

	it("Should preserve a trailing slash", () => {
		expect(splitPathname("/a/")).toEqual(["a", ""]);
	});

	it("Should keep an encoded slash inside a segment", () => {
		expect(splitPathname("/a%2Fb")).toEqual(["a%2Fb"]);
	});

	it("Should handle a pathname without a leading slash", () => {
		expect(splitPathname("a/b")).toEqual(["a", "b"]);
	});
});

describe("joinSegments", () => {
	it("Should produce the root pathname for no segments", () => {
		expect(joinSegments([])).toBe("/");
	});

	it("Should join segments preserving empties", () => {
		expect(joinSegments(["a", "", "b"])).toBe("/a//b");
		expect(joinSegments(["a", ""])).toBe("/a/");
		expect(joinSegments(["a", "b"])).toBe("/a/b");
	});

	it("Should round-trip with splitPathname", () => {
		for (const pathname of ["/", "/a/b", "/a//b", "/a/", "/a%2Fb"]) {
			expect(joinSegments(splitPathname(pathname))).toBe(pathname);
		}
	});
});

describe("encodePathname", () => {
	it("Should encode non-ASCII characters", () => {
		expect(encodePathname("/niño")).toBe("/ni%C3%B1o");
		expect(encodePathname("niño")).toBe("ni%C3%B1o");
	});

	it("Should preserve the leading slash", () => {
		expect(encodePathname("/a/b")).toBe("/a/b");
	});

	it("Should encode reserved characters per segment", () => {
		expect(encodePathname("/a b/c d")).toBe("/a%20b/c%20d");
	});

	it("Should normalize repeated and trailing slashes", () => {
		expect(encodePathname("/a//b/")).toBe("/a/b");
	});

	it("Should produce the root pathname unchanged", () => {
		expect(encodePathname("/")).toBe("/");
		expect(encodePathname("")).toBe("");
	});

	it("Should preserve an already-encoded pathname (idempotent)", () => {
		expect(encodePathname("/files/a%20b")).toBe("/files/a%20b");
		expect(encodePathname("/files/a%2Fb")).toBe("/files/a%2Fb");
		expect(encodePathname("/caf%C3%A9")).toBe("/caf%C3%A9");
	});

	it("Should preserve RFC 3986 path characters", () => {
		expect(encodePathname("/a$b&c+d,e;f=g:h@i")).toBe("/a$b&c+d,e;f=g:h@i");
	});

	it("Should be stable when applied twice", () => {
		for (const pathname of ["/niño", "/files/a%20b", "/a b", "/50%", "/../x"]) {
			expect(encodePathname(encodePathname(pathname))).toBe(encodePathname(pathname));
		}
	});
});
