import { getAuthGeneration } from '../../../../shared/api/auth-token-storage';
import { ApiError, isAbortError } from '../../../../shared/api/http';
import { getSelf } from '../../../auth/api/auth.api';
import {
  createContractorVehicle,
  getContractorVehicle,
  getVehiclePhotos,
  updateContractorVehicle,
  uploadVehiclePhoto,
} from '../api/contractor.api';
import { resumeVehiclePhotoUpload } from '../api/vehicle-photos.api';
import type { VehiclePhotoSlot } from './contractor.types';
import {
  notifyVehicleDraftChange, openDraftPhoto, readVehicleDraft, writeVehicleDraft,
  type ServerVehicleDraft, type VehicleDraft,
} from './vehicle-drafts';
import { getVehiclePhotoIds, hasVehicleBeenApproved, sameServerDraft, sameVehicleForm, toVehicleForm, toVehiclePayload } from './vehicle-editor';

const draftOperations = new Map<string, Promise<unknown>>();

export function isVehicleDraftBusy(id: string) {
  return draftOperations.has(id);
}

export async function runVehicleDraftOperation<T>(draft: Pick<VehicleDraft, 'accountId' | 'id'>, operation: () => Promise<T>): Promise<T> {
  const prior = draftOperations.get(draft.id);
  const pending = (prior ? prior.catch(() => undefined) : Promise.resolve()).then(operation);
  draftOperations.set(draft.id, pending);
  notifyVehicleDraftChange(draft, 'sync');
  try {
    return await pending;
  } finally {
    if (draftOperations.get(draft.id) === pending) {
      draftOperations.delete(draft.id);
      notifyVehicleDraftChange(draft, 'sync');
    }
  }
}

export function checkVehicleDraftSession(generation: number, signal: AbortSignal) {
  if (signal.aborted) {
    const error = new Error('Отправка отменена');
    error.name = 'AbortError';
    throw error;
  }
  if (getAuthGeneration() !== generation) {
    throw new ApiError('Войдите в свой аккаунт и откройте черновик снова', 'SESSION_CHANGED', 401);
  }
}

export async function requireVehicleDraftAccount(accountId: string, generation: number, signal: AbortSignal) {
  checkVehicleDraftSession(generation, signal);
  const user = await getSelf(signal);
  checkVehicleDraftSession(generation, signal);
  if (user.id !== accountId || user.status !== 'active' || !user.roles.includes('contractor')) {
    throw new ApiError('Войдите в аккаунт, в котором создан черновик', 'SESSION_CHANGED', 403);
  }
}

export async function loadServerDraft(id: string, signal?: AbortSignal): Promise<ServerVehicleDraft> {
  const [vehicle, files] = await Promise.all([
    getContractorVehicle(id, signal),
    getVehiclePhotos(id, signal),
  ]);
  return { vehicle, photoIds: getVehiclePhotoIds(files) };
}

function slotError(slot: VehiclePhotoSlot, cause: unknown): Error {
  const error = cause instanceof Error ? cause : new Error('Не удалось загрузить фото');
  return Object.assign(error, { photoSlot: slot });
}

export async function syncVehicleDraft(initial: VehicleDraft, signal: AbortSignal, generation: number) {
  const checkSession = () => checkVehicleDraftSession(generation, signal);
  checkSession();
  let draft = initial;

  function persist(progress: VehicleDraft) {
    const current = readVehicleDraft(initial.accountId, initial.id);
    if (!current) throw new Error('Черновик уже удалён');
    // Keep edits made while the server was processing the previous version of the form.
    writeVehicleDraft({ ...progress, form: current.form, updatedAt: current.updatedAt }, 'sync');
    return progress;
  }

  if (draft.creationUnconfirmed) {
    throw new ApiError(
      'Сервер не подтвердил создание черновика. Проверьте раздел «Моя техника» перед повторным созданием.',
      'VEHICLE_CREATION_UNCONFIRMED', 409,
    );
  }
  if (draft.conflict) {
    throw new ApiError('Черновик изменился на сервере', 'VEHICLE_DRAFT_CONFLICT', 409);
  }
  let server = draft.server;

  function rejectConflict(): never {
    persist({ ...draft, conflict: true });
    throw new ApiError('Черновик изменился на сервере', 'VEHICLE_DRAFT_CONFLICT', 409);
  }

  async function readExistingDraft(id: string) {
    try {
      const remote = await loadServerDraft(id, signal);
      checkSession();
      return remote;
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) rejectConflict();
      throw error;
    }
  }

  if (server) {
    let expected = server;
    const current = await readExistingDraft(expected.vehicle.id);
    if (draft.publishAttempted && (
      current.vehicle.publication_status === 'pending_review' ||
      current.vehicle.publication_status === 'pending_verification' ||
      current.vehicle.publication_status === 'published'
    ) && sameVehicleForm(draft.form, toVehicleForm(current.vehicle))) {
      return { id: current.vehicle.id, payload: toVehiclePayload(draft.form), alreadyPublished: true };
    }
    if (draft.fieldUpdate && sameVehicleForm(draft.fieldUpdate, toVehicleForm(current.vehicle))) {
      expected = { ...expected, vehicle: current.vehicle };
    }
    // Only a slot with an upload started by this editor may have changed during an interrupted send.
    const withoutPendingUploads = { ...current.photoIds };
    for (const [slot, photo] of Object.entries(draft.photos)) {
      if (photo.uploadId) withoutPendingUploads[slot as VehiclePhotoSlot] = expected.photoIds[slot as VehiclePhotoSlot];
    }
    if (!sameServerDraft(expected, { ...current, photoIds: withoutPendingUploads }) ||
        current.vehicle.publication_status !== 'draft' || hasVehicleBeenApproved(current.vehicle)) {
      rejectConflict();
    }
    if (draft.fieldUpdate) draft = persist({ ...draft, server: expected, fieldUpdate: undefined });
    let recoveredUpload = false;
    for (const [slot, photo] of Object.entries(draft.photos)) {
      if (!photo.uploadId) continue;
      checkSession();
      const key = slot as VehiclePhotoSlot;
      try {
        const attached = await resumeVehiclePhotoUpload(expected.vehicle.id, photo.uploadId, signal, photo.transferPending);
        const photoIds = attached ? getVehiclePhotoIds(await getVehiclePhotos(expected.vehicle.id, signal)) : null;
        const previous = draft.server ?? expected;
        const photoId = photoIds?.[key];
        if (attached && !photoId) throw new Error('Сервер ещё обрабатывает фотографию');
        if (attached) recoveredUpload = true;
        draft = persist({
          ...draft,
          server: { ...previous, photoIds: photoId ? { ...previous.photoIds, [key]: photoId } : previous.photoIds },
          photos: { ...draft.photos, [key]: {
            ...photo, uploaded: Boolean(attached) && !photo.replacesUpload, uploadId: undefined,
            transferPending: undefined, replacesUpload: undefined,
          } },
        });
      } catch (error) {
        if (isAbortError(error)) throw error;
        throw slotError(key, error);
      }
    }
    server = recoveredUpload ? await readExistingDraft(expected.vehicle.id) : current;
    if (!sameServerDraft(draft.server ?? expected, server)) rejectConflict();
    if (!sameVehicleForm(draft.form, toVehicleForm(server.vehicle))) {
      checkSession();
      draft = persist({ ...draft, fieldUpdate: draft.form });
      const saved = await updateContractorVehicle(server.vehicle.id, toVehiclePayload(draft.form), signal);
      checkSession();
      server = { ...server, vehicle: saved };
    }
  } else {
    checkSession();
    draft = persist({ ...draft, creationUnconfirmed: true });
    try {
      const saved = await createContractorVehicle(toVehiclePayload(draft.form), signal);
      if (!saved.id) throw new Error('Сервер не вернул идентификатор черновика');
      server = { vehicle: saved, photoIds: {} };
    } catch (error) {
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
        persist({ ...draft, creationUnconfirmed: false });
      } else if (getAuthGeneration() === generation) {
        throw new ApiError(
          'Сервер не подтвердил создание черновика. Проверьте раздел «Моя техника».',
          'VEHICLE_CREATION_UNCONFIRMED', 409,
        );
      }
      throw error;
    }
  }

  draft = persist({ ...draft, server, creationUnconfirmed: false, fieldUpdate: undefined });
  const id = server.vehicle.id;
  const slots = Object.keys(draft.photos) as VehiclePhotoSlot[];
  for (const slot of slots) {
    const photo = draft.photos[slot];
    if (!photo || photo.uploaded) continue;
    try {
      checkSession();
      const file = openDraftPhoto(draft, photo);
      if (!file.exists) throw new Error('Фото отсутствует на устройстве. Добавьте его заново');
      await uploadVehiclePhoto(id, slot, { ...photo, uri: file.uri }, signal, (uploadId, transferPending) => {
        draft = persist({ ...draft, photos: { ...draft.photos, [slot]: { ...photo, uploadId, transferPending } } });
      });
      const files = await getVehiclePhotos(id, signal);
      const photoIds = getVehiclePhotoIds(files);
      if (!photoIds[slot]) throw new Error('Сервер ещё обрабатывает фотографию');
      server = { ...server, photoIds: { ...server.photoIds, [slot]: photoIds[slot] } };
      draft = persist({
        ...draft,
        server,
        photos: { ...draft.photos, [slot]: { ...photo, uploaded: true, uploadId: undefined, transferPending: undefined } },
      });
    } catch (error) {
      if (isAbortError(error)) throw error;
      throw slotError(slot, error);
    }
  }
  return { id, payload: toVehiclePayload(draft.form), alreadyPublished: false };
}
