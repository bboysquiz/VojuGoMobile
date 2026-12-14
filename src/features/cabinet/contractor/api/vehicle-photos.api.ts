import { File as NativeFile } from 'expo-file-system';
import { fetch as expoFetch } from 'expo/fetch';
import { Platform } from 'react-native';
import { ApiError, apiRequest } from '../../../../shared/api/http';
import type {
  VehiclePhotoChangeSet,
  VehiclePhotoFile,
  VehiclePhotoList,
  VehiclePhotoSlot,
  VehiclePhotoUploadCreated,
  VehiclePhotoUploadState,
  VehiclePhotoURL,
  VehicleReplacementPhotoSlot,
  VehicleReview,
} from '../model/contractor.types';

const PHOTO_MAX_BYTES = 10 * 1024 * 1024;
const PHOTO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const POLL_INTERVAL_MS = 1200;

function photosPath(vehicleId: string) {
  return `/vehicles/${encodeURIComponent(vehicleId)}/photos`;
}

function uploadPath(vehicleId: string, uploadId: string) {
  return `/vehicles/${encodeURIComponent(vehicleId)}/photo-uploads/${encodeURIComponent(uploadId)}`;
}

function photoChangesPath(vehicleId: string) {
  return `/vehicles/${encodeURIComponent(vehicleId)}/photo-changes`;
}

export function getVehiclePhotos(vehicleId: string, signal?: AbortSignal) {
  return apiRequest<VehiclePhotoList>(photosPath(vehicleId), { method: 'GET', signal });
}

export function getVehiclePhotoURL(vehicleId: string, slot: VehiclePhotoSlot, signal?: AbortSignal) {
  return apiRequest<VehiclePhotoURL>(`${photosPath(vehicleId)}/${slot}/url`, { method: 'GET', signal });
}

function getVehiclePhotoUpload(vehicleId: string, uploadId: string, signal?: AbortSignal) {
  return apiRequest<VehiclePhotoUploadState>(uploadPath(vehicleId, uploadId), { method: 'GET', signal });
}

function cancelVehiclePhotoUpload(vehicleId: string, uploadId: string, signal?: AbortSignal) {
  return apiRequest<void>(uploadPath(vehicleId, uploadId), { method: 'DELETE', signal });
}

export function getVehiclePhotoChanges(vehicleId: string, signal?: AbortSignal) {
  return apiRequest<VehiclePhotoChangeSet>(photoChangesPath(vehicleId), { method: 'GET', signal });
}

export function getVehiclePhotoChangeURL(vehicleId: string, slot: VehicleReplacementPhotoSlot, signal?: AbortSignal) {
  return apiRequest<VehiclePhotoURL>(`${photoChangesPath(vehicleId)}/${slot}/url`, { method: 'GET', signal });
}

export function submitVehiclePhotoChanges(vehicleId: string, revision: number, signal?: AbortSignal) {
  return apiRequest<VehicleReview>(`${photoChangesPath(vehicleId)}/submit`, {
    method: 'POST',
    body: { revision },
    signal,
  });
}

export function withdrawVehiclePhotoChanges(vehicleId: string, reviewId: string, signal?: AbortSignal) {
  return apiRequest<VehicleReview>(`${photoChangesPath(vehicleId)}/${encodeURIComponent(reviewId)}/withdraw`, {
    method: 'POST',
    signal,
  });
}

function pauseBeforePolling(signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    function abort() {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      const error = new Error('Загрузка отменена');
      error.name = 'AbortError';
      reject(error);
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, POLL_INTERVAL_MS);
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, { once: true });
  });
}

async function waitForVehiclePhotoUpload(
  vehicleId: string,
  initialState: VehiclePhotoUploadState,
  signal?: AbortSignal,
): Promise<VehiclePhotoUploadState> {
  let state = initialState;
  while (state.status === 'pending' || state.status === 'processing') {
    await pauseBeforePolling(signal);
    state = await getVehiclePhotoUpload(vehicleId, state.upload_id, signal);
  }
  if (state.status !== 'attached') {
    throw new ApiError('Не удалось загрузить фотографию', state.reject_code ?? state.status, 0, undefined, state);
  }
  return state;
}

export async function resumeVehiclePhotoUpload(
  vehicleId: string, uploadId: string, signal?: AbortSignal, transferPending = false,
) {
  let state = await getVehiclePhotoUpload(vehicleId, uploadId, signal).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  });
  if (!state) return null;
  if (state.status === 'pending' && transferPending) {
    // The slot cannot accept another upload while this incomplete transfer still owns it.
    try {
      await cancelVehiclePhotoUpload(vehicleId, uploadId, signal);
      return null;
    } catch (error) {
      if (error instanceof ApiError && (error.status === 404 || error.status === 410)) return null;
      if (!(error instanceof ApiError) || error.status !== 409) throw error;
      state = await getVehiclePhotoUpload(vehicleId, uploadId, signal);
    }
  }
  if (state.status === 'pending') {
    try {
      state = await completeVehiclePhotoUpload(vehicleId, uploadId, signal);
    } catch (error) {
      if (error instanceof ApiError && (error.status === 409 || error.status === 410)) return null;
      throw error;
    }
  }
  while (state.status === 'pending' || state.status === 'processing') {
    await pauseBeforePolling(signal);
    state = await getVehiclePhotoUpload(vehicleId, uploadId, signal);
  }
  return state.status === 'attached' ? state : null;
}

function completeVehiclePhotoUpload(vehicleId: string, uploadId: string, signal?: AbortSignal) {
  return apiRequest<VehiclePhotoUploadState>(`${uploadPath(vehicleId, uploadId)}/complete`, {
    method: 'POST', signal,
  });
}

export async function uploadVehiclePhoto(
  vehicleId: string,
  slot: VehiclePhotoSlot,
  photo: VehiclePhotoFile,
  signal?: AbortSignal,
  onProgress?: (uploadId: string, transferPending: boolean) => void,
): Promise<VehiclePhotoUploadState> {
  let file = Platform.OS === 'web' ? photo.file : new NativeFile(photo.uri);
  const type = file?.type ?? photo.type;
  const size = file?.size ?? photo.sizeBytes;
  if (!PHOTO_MIME_TYPES.includes(type)) {
    throw new ApiError('Выберите фотографию в формате JPG, PNG или WebP', 'unsupported_format', 0);
  }
  if (!Number.isSafeInteger(size) || size <= 0 || size > PHOTO_MAX_BYTES) {
    throw new ApiError('Размер фотографии должен быть от 1 байта до 10 МБ', 'size_exceeded', 0);
  }

  if (!file) {
    const response = await fetch(photo.uri, { signal });
    const blob = await response.blob();
    if (!response.ok || blob.size !== size) {
      throw new ApiError('Не удалось прочитать фотографию', 'invalid_image', 0);
    }
    file = new File([blob], photo.name, { type });
  }

  const session = await apiRequest<VehiclePhotoUploadCreated>(`${photosPath(vehicleId)}/${slot}/uploads`, {
    method: 'POST', body: { content_type: type, size_bytes: size }, signal,
  });

  try {
    onProgress?.(session.upload_id, true);
    const url = new URL(session.url);
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || session.method !== 'POST') {
      throw new ApiError('Сервер вернул некорректный адрес загрузки', 'invalid_upload_url', 0);
    }
    if (size > session.max_size_bytes) {
      throw new ApiError('Размер фотографии превышает допустимый для загрузки', 'size_exceeded', 0);
    }
    const body = new FormData();
    for (const [name, value] of Object.entries(session.fields)) body.append(name, value);
    // The signed form requires the file as the last part.
    body.append('file', file);
    const response = await expoFetch(url.toString(), { method: session.method, body, signal, credentials: 'omit' });
    if (!response.ok) {
      throw new ApiError('Не удалось загрузить фотографию', 'photo_transfer_failed', response.status);
    }
    onProgress?.(session.upload_id, false);
  } catch (error) {
    // Free the slot when the file did not reach storage.
    try {
      await cancelVehiclePhotoUpload(vehicleId, session.upload_id, signal);
    } catch {
      // Preserve the original failure instead of masking it with cleanup failure.
    }
    throw error;
  }

  const state = await completeVehiclePhotoUpload(vehicleId, session.upload_id, signal);
  return waitForVehiclePhotoUpload(vehicleId, state, signal);
}
