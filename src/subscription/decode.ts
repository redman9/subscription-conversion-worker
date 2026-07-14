export function decodeBase64Utf8(input: string): string | null {
  const compact = input.replace(/\s+/gu, "");
  if (compact.length === 0 || !/^[A-Za-z0-9+/_-]*={0,2}$/u.test(compact)) {
    return null;
  }

  const firstPadding = compact.indexOf("=");
  if (firstPadding !== -1 && firstPadding < compact.length - 2) {
    return null;
  }

  const withoutPadding = compact.replace(/=+$/u, "");
  if (withoutPadding.length % 4 === 1) {
    return null;
  }

  const standard = withoutPadding.replace(/-/gu, "+").replace(/_/gu, "/");
  const padded = standard.padEnd(Math.ceil(standard.length / 4) * 4, "=");

  try {
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (character) =>
      character.charCodeAt(0),
    );
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(
      bytes,
    );
  } catch {
    return null;
  }
}

export function safeDecodeURIComponent(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}
