import assert from 'node:assert/strict';
import test from 'node:test';
import { matchDispatchAssetNumber } from './dispatch-asset-matcher';

test('matches asset numbers by case and surrounding whitespace only', () => {
  assert.deepEqual(
    matchDispatchAssetNumber(' truck-123 ', [
      { id: 'truck-id', number: 'TRUCK-123' },
      { id: 'other-id', number: 'TRUCK-124' },
    ]),
    { status: 'matched', id: 'truck-id' },
  );
});

test('matches registered aliases to their truck and skid candidates', () => {
  assert.deepEqual(
    matchDispatchAssetNumber('0008', [
      { id: 'truck-id', number: 'TRUCK-123', aliases: ['0008'] },
      { id: 'other-truck-id', number: 'TRUCK-124', aliases: ['0009'] },
    ]),
    { status: 'matched', id: 'truck-id' },
  );
});

test('counts a candidate with a matching number and alias only once', () => {
  assert.deepEqual(
    matchDispatchAssetNumber('TRUCK-123', [
      { id: 'truck-id', number: 'TRUCK-123', aliases: ['TRUCK-123'] },
    ]),
    { status: 'matched', id: 'truck-id' },
  );
});

test('does not choose between duplicate normalized asset numbers', () => {
  assert.deepEqual(
    matchDispatchAssetNumber('SKD123', [
      { id: 'first', number: 'SKD123' },
      { id: 'second', number: ' skd123 ' },
    ]),
    { status: 'ambiguous' },
  );
});

test('does not use a partial asset-number match', () => {
  assert.deepEqual(
    matchDispatchAssetNumber('TRUCK-12', [
      { id: 'truck-id', number: 'TRUCK-123' },
    ]),
    { status: 'not_found' },
  );
});

test('matches formatted truck numbers with separators removed', () => {
  assert.deepEqual(
    matchDispatchAssetNumber('T-32868 LA', [
      { id: 'truck-id', number: 'T32868LA' },
    ]),
    { status: 'matched', id: 'truck-id' },
  );
});

test('matches a bare numeric asset number to a uniquely tagged asset number', () => {
  assert.deepEqual(
    matchDispatchAssetNumber('32868', [
      { id: 'truck-id', number: 'T-32868LA' },
      { id: 'other-truck-id', number: 'T-32869LA' },
    ]),
    { status: 'matched', id: 'truck-id' },
  );
});

test('does not choose between tagged asset numbers with the same numeric core', () => {
  assert.deepEqual(
    matchDispatchAssetNumber('5308', [
      { id: 'first', number: 'SKID-5308A' },
      { id: 'second', number: 'SKID-5308B' },
    ]),
    { status: 'ambiguous' },
  );
});

test('does not combine separate numeric groups when matching', () => {
  assert.deepEqual(
    matchDispatchAssetNumber('1234', [{ id: 'truck-id', number: 'T-12-34LA' }]),
    { status: 'not_found' },
  );
});

test('preserves exact matches when a tagged number shares the numeric core', () => {
  assert.deepEqual(
    matchDispatchAssetNumber('5308', [
      { id: 'exact', number: '5308' },
      { id: 'tagged', number: 'SKID-5308A' },
    ]),
    { status: 'matched', id: 'exact' },
  );
});
