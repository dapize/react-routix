export type { SegmentDescriptor, SegmentType } from "@helpers/pathPattern";

export interface SegmentMatchResult {
	params: Record<string, string>;
	consumedCount: number;
	/** Segments consumed before the trailing splat. */
	staticCount: number;
}
