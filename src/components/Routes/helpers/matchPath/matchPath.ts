import { parsePattern, splitPathname } from "@helpers/pathPattern";
import { buildConsumed, tryMatchSegments } from "../segments";
import type { MatchPathOptions, MatchResult } from "./matchPath.types";

export const matchPath = (pattern: string, pathname: string, options?: MatchPathOptions): MatchResult | null => {
	const pathnameSegments = splitPathname(pathname);

	const result = tryMatchSegments(parsePattern(pattern), pathnameSegments);
	if (!result) return null;

	const resolvedExact = options?.exact ?? options?.end ?? false;
	if (resolvedExact && result.consumedCount !== pathnameSegments.length) return null;

	const consumed = buildConsumed(pathnameSegments, result.consumedCount);

	return {
		params: result.params,
		consumed,
		pathnameBase: buildConsumed(pathnameSegments, result.staticCount),
	};
};
