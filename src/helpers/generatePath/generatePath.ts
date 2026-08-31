import type { GeneratePathParams } from "./generatePath.types";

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

// `encodeURIComponent` also escapes `$ & + , ; = : @`, but RFC 3986 §3.3 allows
// them literally in a path segment — restore them to avoid needlessly rewriting URLs.
const encodePathParam = (value: string): string => {
	return encodeURIComponent(value).replace(/%(?:24|26|2B|2C|3A|3B|3D|40)/g, (match) => PATH_PARAM_OVERESCAPED[match]);
};

const encodeSplat = (value: string): string => value.split("/").map(encodePathParam).join("/");

/**
 * Interpolates params into a route pattern — the inverse of `matchPath`.
 *
 * Throws when a dynamic param value is empty or contains `/`: a dynamic param
 * matches a single, non-empty URL segment, so those values can't round-trip
 * back through `matchPath`.
 */
export const generatePath = <Path extends string>(
	originalPath: Path,
	params: GeneratePathParams<Path> = {} as GeneratePathParams<Path>,
): string => {
	const prefix = originalPath.startsWith("/") ? "/" : "";
	const segments = originalPath.split("/").filter(Boolean);
	const result: string[] = [];

	for (let index = 0; index < segments.length; index++) {
		const segment = segments[index];
		const isLastSegment = index === segments.length - 1;

		if (isLastSegment && segment === "*") {
			const splat = params["*"];
			if (splat != null && splat !== "") {
				result.push(encodeSplat(splat));
			}
			continue;
		}

		if (segment.startsWith(":")) {
			const name = segment.slice(1);
			const value = params[name];
			if (value == null) {
				throw new Error(`Missing ":${name}" param`);
			}
			if (value === "") {
				throw new Error(
					`Param ":${name}" received an empty string. ` +
						"react-navix matches dynamic params against a single, non-empty URL segment, " +
						"so an empty value cannot round-trip back through matchPath.",
				);
			}
			if (value.includes("/")) {
				throw new Error(
					`Param ":${name}" received a value containing "/" ("${value}"). ` +
						"react-navix matches dynamic params against a single URL segment, so this value " +
						'cannot round-trip back through matchPath. Use a splat ("*") for multi-segment values instead.',
				);
			}
			result.push(encodePathParam(value));
			continue;
		}

		result.push(segment);
	}

	return prefix + result.join("/");
};
