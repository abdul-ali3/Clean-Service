import { fetch as expoFetch } from 'expo/fetch';
const API_URL = (process.env.EXPO_PUBLIC_API_URL?.trim() || 'https://clean-service-render-6xmb.vercel.app').replace(/\/+$/, '');
// const API_URL = (process.env.EXPO_PUBLIC_API_URL?.trim() || 'http://192.168.1.2:3000').replace(/\/+$/, '');

export default API_URL;
export function getProfileImageUrl(
  imagePath: string | null | undefined
): string | null {
  if (!imagePath || !imagePath.trim()) {
    return null;
  }

  const normalizedImage = imagePath.trim();

  const imageUrl = /^https?:\/\//i.test(normalizedImage)
    ? normalizedImage
    : `${API_URL.trim()}${normalizedImage}`;

  const separator = imageUrl.includes('?') ? '&' : '?';

  return `${imageUrl}${separator}v=${encodeURIComponent(normalizedImage)}`;
}

export class ApiError extends Error {
  status: number;
  code: string;
  data: unknown;

  constructor(
    message: string,
    status = 0,
    code = 'API_ERROR',
    data: unknown = null
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

type ApiRequestOptions = RequestInit & {
  timeoutMs?: number;
  useExpoFetch?: boolean;
};

export async function apiRequest<T = unknown>(
  endpoint: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const { timeoutMs = 15000, signal, useExpoFetch = false, ...fetchOptions } = options;

  const controller = new AbortController();
  let timedOut = false;

  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const handleAbort = () => controller.abort();

  if (signal?.aborted) {
    controller.abort();
  } else {
    signal?.addEventListener('abort', handleAbort);
  }

  try {
    const response = useExpoFetch
      ? await expoFetch(`${API_URL}${endpoint}`, {
          ...fetchOptions,
          signal: controller.signal,
        })
      : await fetch(`${API_URL}${endpoint}`, {
          ...fetchOptions,
          signal: controller.signal,
        });

    const responseText = await response.text();

    let result: any = null;

    if (responseText.trim()) {
      try {
        result = JSON.parse(responseText);
      } catch {
        if (response.ok) {
          throw new ApiError(
            'Server mengirim respons dengan format yang tidak valid.',
            response.status,
            'INVALID_RESPONSE'
          );
        }
      }
    }

    if (!response.ok) {
      const message =
        typeof result?.message === 'string' && result.message.trim()
          ? result.message
          : `Permintaan gagal (HTTP ${response.status}).`;

      throw new ApiError(
        message,
        response.status,
        response.status === 401 ? 'UNAUTHORIZED' : 'HTTP_ERROR',
        result
      );
    }

    return result as T;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    console.error('[API NETWORK DIAGNOSTIC]', {
      endpoint,
      errorName: error instanceof Error ? error.name : typeof error,
      errorMessage: error instanceof Error ? error.message : String(error),
    });

    if (timedOut) {
      throw new ApiError(
        'Koneksi terlalu lama. Silakan coba kembali.',
        0,
        'TIMEOUT'
      );
    }

    if (signal?.aborted) {
      throw new ApiError(
        'Permintaan dibatalkan.',
        0,
        'REQUEST_ABORTED'
      );
    }

    throw new ApiError(
      'Tidak dapat terhubung ke server. Periksa koneksi internet dan pastikan server aktif.',
      0,
      'NETWORK_ERROR'
    );
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', handleAbort);
  }
}