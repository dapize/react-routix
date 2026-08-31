import { encodePathParam, parsePattern } from "@helpers/pathPattern";
import type { GeneratePathParams } from "./generatePath.types";

const encodeSplat = (value: string): string => value.split("/").map(encodePathParam).join("/");

export const generatePath = <Path extends string>(
	originalPath: Path,
	params: GeneratePathParams<Path> = {} as GeneratePathParams<Path>,
): string => {
	const prefix = originalPath.startsWith("/") ? "/" : "";
	const pattern = parsePattern(originalPath);
	const result: string[] = [];

	for (let index = 0; index < pattern.length; index++) {
		const segment = pattern[index];
		const isLastSegment = index === pattern.length - 1;

		if (segment.type === "wildcard" && isLastSegment) {
			const splat = params["*"];
			if (splat != null && splat !== "") {
				result.push(encodeSplat(splat));
			}
			continue;
		}

		if (segment.type === "dynamic") {
			const name = segment.value;
			const value = params[name];
			if (value == null) {
				throw new Error(`Missing ":${name}" param`);
			}
			result.push(encodePathParam(value));
			continue;
		}

		result.push(segment.value);
	}

	return prefix + result.join("/");
};
