// Just enough of the Workers runtime to typecheck the functions without pulling
// the full workers-types package: D1 and the AI binding are all this code uses.
type D1Result<T = Record<string, unknown>> = { results: T[]; success: boolean; meta: Record<string, unknown> };
interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}
interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
  exec(query: string): Promise<D1Result>;
}
