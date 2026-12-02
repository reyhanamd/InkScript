import { AssignmentSettings, PageNumberPosition } from './types';

export interface DisplayPageNumberInfo {
  visible: boolean;
  displayPageNumber: number;
  displayTotalPages: number;
  boxLabel: string;
  footerLabel: string;
}

export function normalizeStartPageNumber(raw?: number | null): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 1;
  return Math.max(1, Math.min(9999, Math.floor(raw)));
}

export function isPageNumberVisible(
  position?: PageNumberPosition | null
): boolean {
  return position !== 'none';
}

export function getDisplayPageNumberInfo(
  oneBasedPageIndex: number,
  totalPages: number,
  settings: Pick<AssignmentSettings, 'pageNumberPosition' | 'startPageNumber'>
): DisplayPageNumberInfo {
  const safeIndex = Math.max(1, Math.floor(oneBasedPageIndex));
  const safeTotal = Math.max(safeIndex, Math.floor(totalPages));
  const startNum = normalizeStartPageNumber(settings.startPageNumber);
  const displayPageNumber = startNum + (safeIndex - 1);
  const displayTotalPages = startNum + (safeTotal - 1);
  const visible = isPageNumberVisible(settings.pageNumberPosition);

  return {
    visible,
    displayPageNumber,
    displayTotalPages,
    boxLabel: String(displayPageNumber).padStart(2, '0'),
    footerLabel: `Page ${displayPageNumber} of ${displayTotalPages}`,
  };
}
