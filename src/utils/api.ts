export interface SafeParsedResponse<T> {
  ok: boolean;
  status: number;
  isJson: boolean;
  data: T | null;
  rawText: string;
  errorMessage: string | null;
}

export async function readSafeApiResponse<T>(
  response: Response
): Promise<SafeParsedResponse<T>> {
  const rawText = await response.text();
  const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
  const isJson = contentType.includes('application/json');

  let data: T | null = null;
  if (isJson && rawText.trim()) {
    try {
      data = JSON.parse(rawText) as T;
    } catch {
      return {
        ok: false,
        status: response.status,
        isJson: false,
        data: null,
        rawText,
        errorMessage: `Server returned malformed JSON (HTTP ${response.status}): ${rawText.slice(0, 220)}`,
      };
    }
  }

  if (!response.ok) {
    if (data && typeof data === 'object') {
      const obj = data as Record<string, unknown>;
      const errPart = typeof obj.error === 'string' ? obj.error : '';
      const detailPart = typeof obj.details === 'string' ? obj.details : '';
      const combined = [errPart, detailPart].filter(Boolean).join(': ');
      return {
        ok: false,
        status: response.status,
        isJson,
        data,
        rawText,
        errorMessage: combined || `Request failed with HTTP ${response.status}.`,
      };
    }

    const plainSnippet = rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240);
    return {
      ok: false,
      status: response.status,
      isJson: false,
      data: null,
      rawText,
      errorMessage: plainSnippet
        ? `Server returned non-JSON response (HTTP ${response.status}): ${plainSnippet}`
        : `Request failed with HTTP ${response.status}.`,
    };
  }

  if (!isJson) {
    const plainSnippet = rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240);
    if (plainSnippet.toLowerCase().includes('starting server')) {
      return {
        ok: false,
        status: response.status,
        isJson: false,
        data: null,
        rawText,
        errorMessage:
          'The backend server is still starting up. Please wait a few seconds and submit again.',
      };
    }
    return {
      ok: false,
      status: response.status,
      isJson: false,
      data: null,
      rawText,
      errorMessage: plainSnippet
        ? `Expected JSON from server but received non-JSON content (HTTP ${response.status}): ${plainSnippet}`
        : `Expected JSON from server but received empty non-JSON response (HTTP ${response.status}).`,
    };
  }

  return {
    ok: true,
    status: response.status,
    isJson: true,
    data,
    rawText,
    errorMessage: null,
  };
}
