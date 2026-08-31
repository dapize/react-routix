/**
 * Current URL location. `pathname`, `search` and `hash` are percent-encoded
 * (like `window.location`); params from `useParams`/`matchPath` are decoded.
 */
export interface Location<T = unknown> {
	pathname: string;
	search: string;
	hash: string;
	state?: T;
	key?: string;
}
