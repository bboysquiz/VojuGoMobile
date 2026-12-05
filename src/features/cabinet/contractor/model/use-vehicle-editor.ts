import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createContractorVehicle,
  getContractorVehicle,
  getVehiclePhotoChanges,
  getVehiclePhotoChangeURL,
  getVehiclePhotos,
  getVehiclePhotoURL,
  getVehicleTypes,
  updateContractorVehicle,
} from '../api/contractor.api';
import type {
  ContractorVehicle,
  ContractorVehicleFormValue,
  VehiclePhotoChangeSet,
  VehiclePhotoSlot,
  VehicleReplacementPhotoSlot,
  VehicleTypeOption,
} from './contractor.types';
import { hasVehicleBeenApproved, toVehiclePayload, type VehiclePhotoAttachment } from './vehicle-editor';

type PhotoAttachments = Partial<Record<VehiclePhotoSlot, VehiclePhotoAttachment>>;
type LocalPhoto = { slot: VehiclePhotoSlot; attachment: VehiclePhotoAttachment };

type PhotoReplacement = {
  changes: VehiclePhotoChangeSet;
  photos: Partial<Record<VehicleReplacementPhotoSlot, VehiclePhotoAttachment>>;
};

async function loadPhotoReplacement(
  id: string,
  signal?: AbortSignal,
  localPreview?: LocalPhoto,
): Promise<PhotoReplacement> {
  const changes = await getVehiclePhotoChanges(id, signal);
  const entries = changes.candidates.map(({ slot, candidate_id }) => [
    slot,
    localPreview?.slot === slot ? localPreview.attachment : { id: candidate_id },
  ] as const);
  return { changes, photos: Object.fromEntries(entries) };
}

function toForm(vehicle: ContractorVehicle | null): ContractorVehicleFormValue {
  return {
    model: vehicle?.model ?? '',
    license_plate: vehicle?.license_plate ?? '',
    properties: {
      ...vehicle?.properties,
      type: vehicle?.properties.type ?? '',
    },
  };
}

export function useVehicleEditor(vehicleId?: string) {
  const [vehicle, setVehicle] = useState<ContractorVehicle | null>(null);
  const [form, setForm] = useState(() => toForm(null));
  const [types, setTypes] = useState<VehicleTypeOption[]>([]);
  const [photos, setPhotos] = useState<PhotoAttachments>({});
  const [replacement, setReplacement] = useState<PhotoReplacement | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const idRef = useRef(vehicleId);
  const latest = useRef(form);
  const lastSaved = useRef(JSON.stringify(toVehiclePayload(form)));
  const queuedSave = useRef<Promise<string> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const getPreviewUrl = useCallback(async (slot: VehiclePhotoSlot, replacement: boolean, signal: AbortSignal) => {
    const id = idRef.current;
    if (!id) throw new Error('Не удалось получить ссылку на фото');
    const { url } = replacement && slot !== 'sts_front' && slot !== 'sts_back'
      ? await getVehiclePhotoChangeURL(id, slot, signal)
      : await getVehiclePhotoURL(id, slot, signal);
    if (!url) throw new Error('Не удалось получить ссылку на фото');
    return url;
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        const [loadedTypes, loadedVehicle, files] = await Promise.all([
          getVehicleTypes(),
          vehicleId ? getContractorVehicle(vehicleId, signal) : null,
          vehicleId ? getVehiclePhotos(vehicleId, signal) : null,
        ]);
        const loadedReplacement = vehicleId && hasVehicleBeenApproved(loadedVehicle)
          ? await loadPhotoReplacement(vehicleId, signal)
          : null;
        if (signal.aborted) return;
        const loadedForm = toForm(loadedVehicle);
        idRef.current = vehicleId;
        latest.current = loadedForm;
        lastSaved.current = JSON.stringify(toVehiclePayload(loadedForm));
        setVehicle(loadedVehicle);
        setForm(loadedForm);
        setTypes(loadedTypes);
        setPhotos(Object.fromEntries(files?.photos.map(({ slot, photo_id }) => [
          slot,
          { id: photo_id },
        ]) ?? []));
        setReplacement(loadedReplacement);
      } catch (error) {
        if (!signal.aborted)
          setLoadError(
            error instanceof Error
              ? error.message
              : 'Не удалось загрузить технику',
          );
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [vehicleId, attempt]);

  function cancelScheduledSave() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }

  function saveDraft(): Promise<string> {
    cancelScheduledSave();
    const payload = toVehiclePayload(latest.current);
    const serialized = JSON.stringify(payload);
    const queue = queuedSave.current;
    const next = (
      queue ? queue.catch(() => undefined) : Promise.resolve()
    ).then(async () => {
      if (idRef.current && lastSaved.current === serialized)
        return idRef.current;
      const saved = idRef.current
        ? await updateContractorVehicle(idRef.current, payload)
        : await createContractorVehicle(payload);
      idRef.current = saved.id;
      lastSaved.current = serialized;
      return saved.id;
    });
    queuedSave.current = next;
    function finish() {
      if (queuedSave.current === next) queuedSave.current = null;
    }
    void next.then(finish, finish);
    return next;
  }

  function changeForm(value: ContractorVehicleFormValue) {
    latest.current = value;
    setForm(value);
    cancelScheduledSave();
    if (
      lastSaved.current === JSON.stringify(toVehiclePayload(value)) &&
      !queuedSave.current
    )
      return;
    timer.current = setTimeout(() => {
      void saveDraft()
        .then(() => setSaveError(''))
        .catch((error: unknown) => {
          setSaveError(
            error instanceof Error
              ? error.message
              : 'Не удалось сохранить черновик',
          );
        });
    }, 500);
  }

  function retry() {
    setLoadError('');
    setLoading(true);
    setAttempt((current) => current + 1);
  }

  return {
    vehicle,
    form,
    types,
    photos,
    setPhotos,
    replacement,
    async refreshReplacement(id: string, localPreview?: LocalPhoto) {
      setReplacement(await loadPhotoReplacement(id, undefined, localPreview));
    },
    getPreviewUrl,
    loading,
    loadError,
    saveError,
    retry,
    changeForm,
    saveDraft,
    hasUnsavedChanges: () =>
      Boolean(queuedSave.current) ||
      lastSaved.current !== JSON.stringify(toVehiclePayload(latest.current)),
  };
}
