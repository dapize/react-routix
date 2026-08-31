import { safeDecode } from "@helpers/safeDecode";
import type { SegmentDescriptor } from "./pathPattern.types";

const PATH_PARAM_OVERESCAPED: Record<string, string> = {
	"%24": "$",
	"%26": "&",
	"%2B": "+",
	"%2C": ",",
	"%3A": ":",
	"%3B": ";",
	"%3D": "=",
	"%40": "@",
};

// Restores `$ & + , ; = : @`, which RFC 3986 §3.3 allows literally in a path
// segment but `encodeURIComponent` escapes.
export const encodePathParam = (value: string): string => {
	return encodeURIComponent(value).replace(/%(?:24|26|2B|2C|3A|3B|3D|40)/g, (match) => PATH_PARAM_OVERESCAPED[match]);
};

export const decodePathParam = (value: string): string => safeDecode(value);

export const parsePattern = (path: string): SegmentDescriptor[] => {
	const rawSegments = path.split("/").filter(Boolean);

	return rawSegments.map((segment) => {
		if (segment === "*") {
			return { type: "wildcard" as const, value: "*" };
		}

		if (segment.startsWith(":")) {
			return { type: "dynamic" as const, value: segment.slice(1) };
		}

		return { type: "static" as const, value: segment };
	});
};

// Preserves empty segments so an encoded slash (`%2F`) stays inside its segment.
export const splitPathname = (pathname: string): string[] => {
	if (pathname === "" || pathname === "/") return [];
	return pathname.replace(/^\//, "").split("/");
};

export const joinSegments = (segments: string[]): string => {
	return `/${segments.join("/")}`;
};

// Idempotent: leaves valid `%XX` untouched, so an already-encoded path is not
// double-encoded.
export const encodePathname = (pathname: string): string => {
	const prefix = pathname.startsWith("/") ? "/" : "";
	const encoded = pathname.split("/").filter(Boolean).map(encodePathParam).join("/");
	return prefix + encoded.replace(/%25([0-9A-Fa-f]{2})/g, "%$1");
};
