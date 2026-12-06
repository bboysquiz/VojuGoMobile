import type {
  ContractorVehicle,
  ContractorVehicleFormValue,
  CreateContractorVehicleRequest,
  VehiclePhotoSlot,
  VehiclePhotoList,
  VehicleProperties,
  VehiclePropertyValue,
  VehicleType,
} from './contractor.types';
import type { ServerVehicleDraft, VehiclePhotoIds } from './vehicle-drafts';

export const stsSlots = ['sts_front', 'sts_back'] as const;
export const equipmentSlots = ['front', 'rear', 'left', 'right'] as const;
export const VEHICLE_PLATE_MAX_LENGTH = 15;

export type VehiclePhotoAttachment = { id: string; localUri?: string };

export function hasVehicleBeenApproved(vehicle: ContractorVehicle | null) {
  return Boolean(vehicle?.first_published_at || vehicle?.publication_status === 'published');
}

export function toVehicleForm(vehicle?: ContractorVehicle | null): ContractorVehicleFormValue {
  return {
    model: vehicle?.model ?? '',
    license_plate: vehicle?.license_plate ?? '',
    properties: { ...vehicle?.properties, type: vehicle?.properties.type ?? '' },
  };
}

export function getVehiclePhotoIds(files: VehiclePhotoList): VehiclePhotoIds {
  return Object.fromEntries(files.photos.map(({ slot, photo_id }) => [slot, photo_id]));
}

export function sameVehicleForm(a: ContractorVehicleFormValue, b: ContractorVehicleFormValue) {
  const left = toVehiclePayload(a);
  const right = toVehiclePayload(b);
  if (left.model !== right.model || left.license_plate !== right.license_plate) return false;
  const leftProperties: Record<string, VehiclePropertyValue> = left.properties ?? {};
  const rightProperties: Record<string, VehiclePropertyValue> = right.properties ?? {};
  return [...Object.keys(leftProperties), ...Object.keys(rightProperties)]
    .every((key) => leftProperties[key] === rightProperties[key]);
}

export function sameServerDraft(a: ServerVehicleDraft, b: ServerVehicleDraft) {
  return a.vehicle.id === b.vehicle.id &&
    a.vehicle.publication_status === b.vehicle.publication_status &&
    hasVehicleBeenApproved(a.vehicle) === hasVehicleBeenApproved(b.vehicle) &&
    sameVehicleForm(toVehicleForm(a.vehicle), toVehicleForm(b.vehicle)) &&
    [...stsSlots, ...equipmentSlots].every((slot) => a.photoIds[slot] === b.photoIds[slot]);
}

export const photoLabels: Record<VehiclePhotoSlot, string> = {
  sts_front: 'Лицевая',
  sts_back: 'Оборотная',
  front: 'Спереди',
  rear: 'Сзади',
  left: 'Слева',
  right: 'Справа',
};

const craneFields = [
  {
    key: 'side_capacity',
    label: 'Грузоподъёмность борта, т',
    values: [5, 8, 10, 12, 15, 20],
    required: 'Укажите грузоподъёмность борта',
  },
  {
    key: 'boom_capacity',
    label: 'Грузоподъёмность стрелы, т',
    values: [3, 5, 7, 9],
    required: 'Укажите грузоподъёмность стрелы',
  },
  {
    key: 'bed_length',
    label: 'Длина борта, м',
    values: [5, 6, 7, 8, 9, 12, 14],
    required: 'Укажите длину борта',
  },
];
const dumpFields = [
  {
    key: 'capacity',
    label: 'Объём кузова, м³',
    values: [20, 25, 35, 45],
    required: 'Укажите объём кузова',
  },
];

export function getBooleanFields(type: VehicleType | '') {
  if (type === 'backhoe_loader')
    return [
      { key: 'auger', label: 'Шнек' },
      { key: 'hydraulic_hammer', label: 'Гидромолот' },
      { key: 'narrow_bucket', label: 'Узкий ковш' },
    ];
  if (type === 'mini_loader') return [{ key: 'brush', label: 'Щётка' }];
  return [];
}

export function getNumberFields(type: VehicleType | '') {
  if (type === 'crane_truck') return craneFields;
  if (type === 'dump_truck') return dumpFields;
  return [];
}

export function toVehiclePayload(
  form: ContractorVehicleFormValue,
): CreateContractorVehicleRequest {
  return {
    model: form.model.trim(),
    license_plate: form.license_plate.replace(/\s/g, '').toUpperCase(),
    ...(form.properties.type
      ? { properties: form.properties as VehicleProperties }
      : {}),
  };
}

export function validateVehicle(
  form: ContractorVehicleFormValue,
  photos: Partial<Record<VehiclePhotoSlot, VehiclePhotoAttachment>>,
) {
  const errors: Record<string, string> = {};
  if (!form.license_plate.trim()) errors.license_plate = 'Введите госномер';
  if (!form.properties.type) errors['properties.type'] = 'Выберите тип техники';
  if (!form.model.trim()) errors.model = 'Введите название техники';
  for (const field of getNumberFields(form.properties.type)) {
    if (!Number(form.properties[field.key]))
      errors['properties.' + field.key] = field.required;
  }
  for (const slot of stsSlots) {
    if (!photos[slot])
      errors['photos.' + slot] = 'Добавьте фото обеих сторон СТС';
  }
  for (const slot of equipmentSlots) {
    if (!photos[slot])
      errors['photos.' + slot] = 'Добавьте фото техники со всех четырёх сторон';
  }
  return errors;
}
