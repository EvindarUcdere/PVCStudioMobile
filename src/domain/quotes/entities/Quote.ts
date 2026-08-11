export type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'rejected';

export type QuoteItem = {
  id: string;
  designId: string;
  designName: string;
  width: number;
  height: number;
  quantity: number;
  profileSystemName: string;
  colorName: string;
  glassTypeName: string;
  unitTotal: number;
  lineTotal: number;
};

export type Quote = {
  id: string;
  designId: string;
  jobId: string | null;
  customerId: string | null;
  designName: string;
  customerName: string | null;
  customerPhone: string | null;
  note: string | null;
  status: QuoteStatus;
  items: QuoteItem[];
  subtotal: number;
  discountTotal: number;
  width: number;
  height: number;
  quantity: number;
  profileSystemName: string;
  colorName: string;
  glassTypeName: string;
  unitTotal: number;
  total: number;
  message: string;
  createdAt: string;
  updatedAt: string;
};
