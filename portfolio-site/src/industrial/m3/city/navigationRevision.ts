/**
 * W05 navigation-DATA change token only. W06 owns its own future connector
 * generator and traffic-policy revisions; this digest never attempts to encode
 * their runtime behaviour.
 *
 * Encode explicitly ordered arrays, not JSON objects or source traversal order.
 * Numeric components are quantized to 0.0001 source units before hashing.
 * FNV-1a 64 is a deterministic change token, not an authentication digest.
 */
export type NavigationRevisionField =
  | string | number | boolean | null | readonly NavigationRevisionField[];

function canonicalize(field: NavigationRevisionField): NavigationRevisionField {
  if (typeof field === "number") {
    if (!Number.isFinite(field)) throw new Error("Nonfinite navigation revision field");
    const integer = Math.round(field * 10_000);
    if (!Number.isSafeInteger(integer)) {
      throw new Error("Navigation revision number exceeds safe quantized range");
    }
    return integer === 0 ? 0 : integer;
  }
  if (Array.isArray(field)) return field.map(canonicalize);
  if (field === null || typeof field === "string" || typeof field === "boolean") {
    return field;
  }
  throw new Error("Navigation revision only accepts explicitly ordered scalar arrays");
}

/** Revision is independent of object key insertion order and source array ordering. */
export function createNavigationDataRevision(
  orderedProjection: readonly NavigationRevisionField[],
): string {
  const canonical = "m5-navigation/1.0\n" + JSON.stringify(canonicalize(orderedProjection));
  const bytes = new TextEncoder().encode(canonical);
  let hash = 0xcbf29ce484222325n;
  for (const byte of bytes) {
    hash = ((hash ^ BigInt(byte)) * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return `m5r1:${hash.toString(16).padStart(16, "0")}`;
}
