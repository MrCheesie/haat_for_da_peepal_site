export type TableSize = 'small' | 'medium' | 'large';
export type TableState = 'available' | 'reserved' | 'bought';

/** A row of the NocoDB `tables` table, normalised. */
export interface StallRecord {
  /** NocoDB's own primary key, needed for PATCH requests. */
  rowId: string | number | null;
  /** Name of that primary key column (`Id`, or `table_id` if the table uses it). */
  rowKey: string;
  table_id: number;
  location: string;
  size: TableSize;
  price: number | null;
  state: TableState;
  owner_name: string | null;
  owner_email: string | null;
  owner_contact_no: string | null;
  owner_selling_what: string | null;
  has_owner_been_emailed: boolean;
}

/** What the browser is allowed to know about a stall. */
export interface PublicStall {
  table_id: number;
  location: string;
  size: TableSize;
  price: number | null;
  state: TableState;
  owner_selling_what: string | null;
}

export interface BookingRequest {
  table_id: number;
  size: TableSize;
  email: string;
  name: string;
  contact: string;
  selling: string;
}
