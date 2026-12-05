import type { VehicleType, VehicleProperties, VehiclePropertyValue } from '../../model/vehicle';
export { getVehicleTypeLabel, getVehiclePropertyLabel, formatVehiclePropertyValue, getVehiclePropertyEntries } from '../../model/vehicle';
export type { VehicleType, VehicleProperties, VehiclePropertyValue } from '../../model/vehicle';

export interface VehiclePropertiesFormValue {
  type: VehicleType | '';

  [key: string]:
    | VehicleType
    | ''
    | VehiclePropertyValue;
}

export interface ContractorVehicle {
  id: string;
  model: string;
  license_plate: string;
  properties: Partial<VehicleProperties>;
  publication_status: VehiclePublicationStatus;
  verification_status: VehicleVerificationStatus;
  first_published_at?: string | null;
  publication_rejection_reason?: string | null;
  field_comments?: Record<string, string> | null;
  sts?: string | null;
  owner_id?: string;
}

export type VehiclePublicationStatus = 'draft' | 'pending_verification' | 'pending_review' | 'published';
export type VehicleVerificationStatus = 'unverified' | 'pending' | 'verified' | 'not_found' | 'verification_failed';

export interface ContractorVehicleFormValue {
  model: string;
  license_plate: string;
  properties: VehiclePropertiesFormValue;
}

export interface CreateContractorVehicleRequest {
  model: string;
  license_plate: string;
  properties?: VehicleProperties;
}

export interface VehiclePublishValidation {
  vehicle_id: string;
  errors: { field: string; message: string; code?: string }[];
}

export type VehicleReplacementPhotoSlot = 'front' | 'rear' | 'left' | 'right';
export type VehiclePhotoSlot = VehicleReplacementPhotoSlot | 'sts_front' | 'sts_back';

export interface VehiclePhoto {
  slot: VehiclePhotoSlot;
  photo_id: string;
  width: number;
  height: number;
  content_type: string;
  size_bytes: number;
  created_at: string;
}

export interface VehiclePhotoList {
  photos: VehiclePhoto[];
  slots?: { slot: VehiclePhotoSlot; photo_id?: string | null; active_upload_id?: string | null }[] | null;
}

export interface VehiclePhotoCandidate extends Omit<VehiclePhoto, 'slot' | 'photo_id'> {
  slot: VehicleReplacementPhotoSlot;
  candidate_id: string;
}

export interface VehiclePhotoChangeSet {
  revision: number;
  candidates: VehiclePhotoCandidate[];
  submitted_review_id?: string | null;
  last_rejection_reason?: string | null;
}

export interface VehicleReview {
  id: string;
  vehicle_id: string;
  kind: 'publication' | 'photo_replacement';
  status: 'pending_verification' | 'pending_review' | 'approved' | 'rejected' | 'withdrawn';
  submitted_at: string;
  ready_at?: string | null;
  resolved_at?: string | null;
  reviewer_id?: string | null;
  verification_id?: string | null;
  photo_set_revision?: number | null;
  rejection_reason?: string | null;
  field_comments?: Record<string, string> | null;
}

export interface VehiclePhotoURL {
  url: string;
  expires_at: string;
}

export interface VehiclePhotoFile {
  uri: string;
  name: string;
  type: string;
  sizeBytes: number;
  file?: File;
}

export interface VehiclePhotoUploadCreated {
  upload_id: string;
  method: 'POST';
  url: string;
  fields: Record<string, string>;
  upload_expires_at: string;
  session_expires_at: string;
  max_size_bytes: number;
}

export interface VehiclePhotoUploadState {
  upload_id: string;
  vehicle_id: string;
  slot: VehiclePhotoSlot;
  status: 'pending' | 'processing' | 'attached' | 'rejected' | 'failed' | 'cancelled' | 'expired';
  created_at: string;
  session_expires_at: string;
  upload_expires_at: string;
  reject_code?: string | null;
}

export interface VehicleTypeOption {
  value: VehicleType;
  label: string;
}

export type ContractorOrderStatus =
  | 'OPEN'
  | 'RESPONDED'
  | 'ASSIGNED'
  | 'COMPLETED'
  | 'CANCELLED';

export type ContractorOrderResponseStatus =
  | 'pending'
  | 'chosen'
  | 'not_chosen';

export type ContractorPriceUnit =
  | 'per_hour'
  | 'per_order';

export interface ContractorOrder {
  id: string;
  title: string;
  customer_id: string;
  customer_name?: string | null;
  address: string;
  needed_at: string;
  price: number;
  price_unit: ContractorPriceUnit;
  status: ContractorOrderStatus;
  created_at: string;
  comment?: string;
  contractor_id?: string;
  vehicle_properties: VehicleProperties;
}

export interface ContractorOrderResponse {
  id: string;
  order_id: string;
  contractor_id: string;

  contractor_name?: string | null;
  contractor_company_name?: string | null;
  contractor_phone?: string | null;

  vehicle_id?: string;

  status: ContractorOrderResponseStatus;
  created_at: string;
}

export interface ContractorResponseEntry {
  order: ContractorOrder;
  response: ContractorOrderResponse;
}

export interface OrderCustomerContact {
  name: string;
  phone: string;
}

export interface ContractorRating {
  completed_orders_count: number;
  average_rating: number;
}

export interface ContractorCompletedOrder
  extends ContractorOrder {
  rating?: number | null;
  review_comment?: string | null;
}

export function createDefaultVehicleProperties(
  type: VehicleType
): VehicleProperties {
  switch (type) {
    case 'crane_truck':
      return {
        type,
        side_capacity: 5,
        boom_capacity: 3,
        bed_length: 5,
      };

    case 'dump_truck':
      return {
        type,
        capacity: 20,
      };

    case 'backhoe_loader':
      return {
        type,
        auger: false,
        hydraulic_hammer: false,
        narrow_bucket: false,
      };

    case 'mini_loader':
      return {
        type,
        brush: false,
      };

    case 'tractor':
    case 'aerial_platform':
    case 'tow_truck':
      return {
        type,
      };
  }
}
