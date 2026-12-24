import type { Kind } from '../lib/review.ts';

const names: Record<Kind, string[]> = {
  date: ['Delivered on', 'Course date', 'Date of birth', 'Invoice date', 'Pay by', 'Brought in', 'Ready on'],
  time: ['Time'],
  amount: ['Net amount', 'VAT 20 %', 'Total', 'Agreed price'],
  number: ['Parcels', 'People in your group', 'Marks from 1 to 10', 'Age', 'Places left', 'Room', 'Hours', 'Ticket'],
  code: ['Delivery note no.', 'Order no.', 'Request no.', 'Invoice no.', 'Reference', 'Frame number', 'Postcode'],
  email: ['Email 1', 'Email 2', 'Email 3', 'Email 4'],
};

/** What the fields of the demo forms are for. Set by us, as whoever sets up a form would. */
export const kinds: Record<string, Kind> = Object.fromEntries(
  Object.entries(names).flatMap(([kind, all]) => all.map((name) => [name, kind as Kind])),
);
