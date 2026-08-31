type Simplify<T> = { [K in keyof T]: T[K] } & {};

type ParseSegmentParams<Path extends string> = Path extends `${infer Left}/${infer Right}`
	? ParseSegmentParams<Left> & ParseSegmentParams<Right>
	: Path extends `:${infer Name}`
		? { [K in Name]: string }
		: unknown;

type ParseParams<Path extends string> = Path extends "*"
	? { "*"?: string }
	: Path extends `${infer Rest}/*`
		? { "*"?: string } & ParseParams<Rest>
		: ParseSegmentParams<Path>;

/** Parameter names in a path pattern, including the `*` splat. */
export type PathParam<Path extends string> = keyof ParseParams<Path> & string;

/**
 * The params object accepted by `generatePath` for a given path pattern:
 * required params are enforced, the splat (`*`) is optional, and extra keys
 * are allowed.
 */
export type GeneratePathParams<Path extends string> = Simplify<ParseParams<Path> & { [key: string]: string | null | undefined }>;
