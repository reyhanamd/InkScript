import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDisplayPageNumberInfo,
  isPageNumberVisible,
  normalizeStartPageNumber,
} from './page-numbering';

test('normalizeStartPageNumber clamps and defaults invalid numbers to 1', () => {
  assert.equal(normalizeStartPageNumber(undefined), 1);
  assert.equal(normalizeStartPageNumber(0), 1);
  assert.equal(normalizeStartPageNumber(-4), 1);
  assert.equal(normalizeStartPageNumber(5.9), 5);
  assert.equal(normalizeStartPageNumber(12), 12);
});

test('getDisplayPageNumberInfo calculates offset page numbers and keeps/hides visibility', () => {
  const hidden = getDisplayPageNumberInfo(2, 4, {
    pageNumberPosition: 'none',
    startPageNumber: 5,
  });
  assert.equal(hidden.visible, false);
  assert.equal(isPageNumberVisible('none'), false);

  const visible = getDisplayPageNumberInfo(2, 4, {
    pageNumberPosition: 'bottom-right',
    startPageNumber: 5,
  });
  assert.equal(visible.visible, true);
  assert.equal(visible.displayPageNumber, 6);
  assert.equal(visible.displayTotalPages, 8);
  assert.equal(visible.boxLabel, '06');
  assert.equal(visible.footerLabel, 'Page 6 of 8');
});
