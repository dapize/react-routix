import { decodePathParam, joinSegments, type SegmentDescriptor } from "@helpers/pathPattern";
import type { SegmentMatchResult } from "./segments.types";

export { parsePattern as parseSegments } from "@helpers/pathPattern";

export const buildConsumed = (segments: string[], count: number): string => {
	return joinSegments(segments.slice(0, count));
};

export const tryMatchSegments = (patternSegments: SegmentDescriptor[], pathSegments: string[]): SegmentMatchResult | null => {
	const params: Record<string, string> = {};

	for (let segmentIndex = 0; segmentIndex < patternSegments.length; segmentIndex++) {
		const patternSegment = patternSegments[segmentIndex];
		const pathSegment = pathSegments[segmentIndex];

		if (patternSegment.type === "wildcard") {
			// A wildcard is only valid as the last segment.
			if (segmentIndex !== patternSegments.length - 1) return null;

			params["*"] = pathSegments.slice(segmentIndex).map(decodePathParam).join("/");
			return { params, consumedCount: pathSegments.length, staticCount: segmentIndex };
		}

		if (pathSegment === undefined) return null;

		if (patternSegment.type === "static") {
			if (decodePathParam(pathSegment) !== patternSegment.value) return null;
		} else {
			params[patternSegment.value] = decodePathParam(pathSegment);
		}
	}

	return { params, consumedCount: patternSegments.length, staticCount: patternSegments.length };
};
