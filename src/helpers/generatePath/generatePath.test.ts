import { describe, expect, it } from "vitest";

import { matchPath } from "@components/Routes/helpers/matchPath";
import { generatePath } from "./generatePath";
import type { GeneratePathParams, PathParam } from "./generatePath.types";

describe("generatePath", () => {
	describe("with no params", () => {
		it("Should return the path unchanged When it has no placeholders", () => {
			expect(generatePath("/")).toBe("/");
			expect(generatePath("/courses")).toBe("/courses");
		});
	});

	describe("path normalization", () => {
		it("Should collapse repeated slashes and drop trailing slashes", () => {
			expect(generatePath("//courses//")).toBe("/courses");
			expect(generatePath("/courses/")).toBe("/courses");
		});

		it("Should preserve relative paths without adding a leading slash", () => {
			expect(generatePath("courses")).toBe("courses");
			expect(generatePath("")).toBe("");
		});
	});

	describe("with dynamic params", () => {
		it("Should interpolate a single param", () => {
			expect(generatePath("/courses/:id", { id: "routing" })).toBe("/courses/routing");
		});

		it("Should interpolate multiple params", () => {
			expect(generatePath("/courses/:id/student/:studentId", { id: "routing", studentId: "matt" })).toBe("/courses/routing/student/matt");
		});

		it("Should support dashes in param names", () => {
			expect(generatePath("/courses/:foo-bar", { "foo-bar": "baz" })).toBe("/courses/baz");
		});

		it("Should treat the full rest of the segment as the param name", () => {
			expect(generatePath("/books/:id.json", { "id.json": "42.json" })).toBe("/books/42.json");
		});

		it("Should not interpolate partial params in static segments", () => {
			expect(generatePath("foo:bar", { bar: "baz" })).toBe("foo:bar");
			expect(generatePath("/foo:bar", { bar: "baz" })).toBe("/foo:bar");
		});
	});

	describe("with a param containing a slash", () => {
		it("Should encode the slash so it round-trips back through matchPath", () => {
			expect(generatePath("/courses/:id", { id: "a/b" })).toBe("/courses/a%2Fb");
		});
	});

	describe("with an empty param value", () => {
		it("Should produce a trailing slash so an empty value round-trips back through matchPath", () => {
			expect(generatePath("/courses/:id", { id: "" })).toBe("/courses/");
		});

		it("Should omit the splat When its value is an empty string", () => {
			expect(generatePath("/courses/*", { "*": "" })).toBe("/courses");
		});
	});

	describe("param encoding", () => {
		it("Should encode characters that would change the URL structure", () => {
			expect(generatePath("/courses/:id", { id: "a b?c#d%e" })).toBe("/courses/a%20b%3Fc%23d%25e");
			expect(generatePath("/courses/:id", { id: "café…" })).toBe("/courses/caf%C3%A9%E2%80%A6");
		});

		it("Should preserve characters RFC 3986 allows literally in a path segment", () => {
			expect(generatePath("/courses/:id", { id: "$&+,;=:@" })).toBe("/courses/$&+,;=:@");
			expect(generatePath("/releases/:version", { version: "1.0.0+1" })).toBe("/releases/1.0.0+1");
		});
	});

	describe("with a splat", () => {
		it("Should interpolate a trailing splat preserving separators", () => {
			expect(generatePath("/courses/*", { "*": "routing/grades" })).toBe("/courses/routing/grades");
			expect(generatePath("*", { "*": "routing/grades" })).toBe("routing/grades");
			expect(generatePath("/*", { "*": "routing/grades" })).toBe("/routing/grades");
		});

		it("Should encode the splat per segment", () => {
			expect(generatePath("/courses/*", { "*": "a b/c#d" })).toBe("/courses/a%20b/c%23d");
		});

		it("Should omit a missing splat and trim the trailing slash", () => {
			expect(generatePath("/courses/*", {})).toBe("/courses");
			expect(generatePath("/*", {})).toBe("/");
			expect(generatePath("*", {})).toBe("");
		});

		it("Should not treat a non-last '*' as a splat", () => {
			expect(generatePath("foo*", { "*": "bar" })).toBe("foo*");
		});
	});

	describe("with missing params", () => {
		it("Should throw When a required param is missing", () => {
			// @ts-expect-error missing required "lang"
			expect(() => generatePath("/:lang/login", {})).toThrow(/Missing ":lang" param/);
		});
	});

	describe("with extraneous params", () => {
		it("Should ignore extra keys", () => {
			expect(generatePath("/", { course: "routing" })).toBe("/");
			expect(generatePath("/courses", { course: "routing" })).toBe("/courses");
			expect(generatePath("/courses/:id", { id: "routing", extra: "ignored" })).toBe("/courses/routing");
		});
	});

	describe("as the inverse of matchPath", () => {
		it("Should round-trip a simple param", () => {
			const generated = generatePath("/courses/:id", { id: "routing" });
			expect(matchPath("/courses/:id", generated)).toMatchObject({ params: { id: "routing" } });
		});

		it("Should round-trip a param containing a slash", () => {
			const generated = generatePath("/courses/:id", { id: "a/b" });
			expect(generated).toBe("/courses/a%2Fb");
			expect(matchPath("/courses/:id", generated)).toMatchObject({ params: { id: "a/b" } });
		});

		it("Should round-trip an empty param value", () => {
			const generated = generatePath("/courses/:id", { id: "" });
			expect(generated).toBe("/courses/");
			expect(matchPath("/courses/:id", generated)).toMatchObject({ params: { id: "" } });
		});

		it("Should round-trip a param with non-ASCII characters", () => {
			const generated = generatePath("/café/:id", { id: "café" });
			expect(matchPath("/café/:id", generated)).toMatchObject({ params: { id: "café" } });
		});

		it("Should round-trip a splat with empty segments", () => {
			const generated = generatePath("/files/*", { "*": "a//b" });
			expect(generated).toBe("/files/a//b");
			expect(matchPath("/files/*", generated)).toMatchObject({ params: { "*": "a//b" } });
		});
	});

	describe("generatePath types", () => {
		it("Should enforce required params and reject wrong keys at compile time", () => {
			// @ts-expect-error missing required "id"
			expect(() => generatePath("/users/:id", {})).toThrow(/Missing ":id" param/);
			// @ts-expect-error wrong param key "userId"
			expect(() => generatePath("/users/:id", { userId: "42" })).toThrow(/Missing ":id" param/);
			// @ts-expect-error null is not assignable to a string param value
			expect(() => generatePath("/users/:id", { id: null })).toThrow(/Missing ":id" param/);
		});

		it("Should infer param names and the splat via GeneratePathParams", () => {
			type Params = GeneratePathParams<"/users/:id/teams/:teamId/*">;
			const params: Params = { id: "1", teamId: "2", "*": "members" };
			expect(generatePath("/users/:id/teams/:teamId/*", params)).toBe("/users/1/teams/2/members");
		});

		it("Should extract param names via PathParam", () => {
			type Names = PathParam<"/users/:id/teams/:teamId/*">;
			const id: Names = "id";
			const teamId: Names = "teamId";
			const splat: Names = "*";
			expect([id, teamId, splat]).toEqual(["id", "teamId", "*"]);
		});
	});
});
