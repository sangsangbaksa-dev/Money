import { renderPacketSlips } from '../js/lib/packet-slip.js';
import { printSheet, clearPrintSheet } from './print-help.js';

export const clearSlips = clearPrintSheet;
export function printSlips(personal, help) {
  printSheet('packet-slips', 'packet-slip-print', host => renderPacketSlips(host, personal), help);
}
