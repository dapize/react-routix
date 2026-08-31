export type SegmentType = "static" | "dynamic" | "wildcard";

export interface SegmentDescriptor {
	type: SegmentType;
	value: string;
}
