import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSearchIndex, foldKazakh, searchPeople, transliterate } from '../src/utils/search.js';
import { findRelationshipPath, getTreeStats } from '../src/utils/path.js';
import { formatBirthday } from '../src/utils/person.js';
import { getRelatives } from '../src/utils/relations.js';
import familyData from '../src/data/family.json' with { type: 'json' };

test('transliterate - converts Kazakh Cyrillic to Latin', () => {
  assert.equal(transliterate('Жаржан'), 'zharzhan');
  assert.equal(transliterate('Алмағамбет'), 'almagambet');
});

test('foldKazakh - folds Kazakh letters and labial assimilation', () => {
  assert.equal(foldKazakh('Алмағанбет'), foldKazakh('Алмағамбет'));
  assert.equal(foldKazakh('Құлмырза'), 'кулмырза');
});

test('searchPeople - matches exact, Latin, alternate Kazakh spelling, birthday, and notes', () => {
  const index = buildSearchIndex(familyData);

  const latin = searchPeople(index, 'zharzhan');
  assert.equal(latin[0].person.name, 'Жаржан');

  const altSpelling = searchPeople(index, 'Алмағанбет');
  assert.ok(altSpelling.some((r) => r.person.name === 'Алмағамбет'));

  const byNote = searchPeople(index, 'Шалқар');
  assert.ok(byNote.length >= 2);
  assert.ok(byNote.every((r) => r.matchedNotes));

  const byYear = searchPeople(index, '1912');
  assert.equal(byYear[0].person.name, 'Бақыт');
  assert.equal(byYear[0].matchedNotes, false);

  assert.deepEqual(searchPeople(index, '   '), []);
});

test('findRelationshipPath - resolves direct, self, cross-branch, and missing paths', () => {
  const zharzhan = familyData.find((d) => d.name === 'Жаржан');
  const mereke = familyData.find((d) => d.name === 'Мереке');
  const berik = familyData.find((d) => d.name === 'Берік' && d.lastName === 'Дадабаев');

  const selfPath = findRelationshipPath(familyData, zharzhan.id, zharzhan.id);
  assert.equal(selfPath.length, 1);
  assert.equal(selfPath[0].via, null);

  const spousePath = findRelationshipPath(familyData, zharzhan.id, mereke.id);
  assert.equal(spousePath.length, 2);
  assert.equal(spousePath[1].via, 'spouse');

  const inLawPath = findRelationshipPath(familyData, zharzhan.id, berik.id);
  assert.equal(inLawPath.length, 3);
  assert.equal(inLawPath[1].person.id, mereke.id);
  assert.equal(inLawPath[2].via, 'father');

  assert.equal(findRelationshipPath(familyData, zharzhan.id, 'nonexistent'), null);
});

test('getTreeStats - reports total count and max generation depth', () => {
  const stats = getTreeStats(familyData);
  assert.equal(stats.count, familyData.length);
  assert.ok(stats.generations >= 17);
});

test('formatBirthday - formats year, year-month, and full date in kk and en', () => {
  assert.deepEqual(formatBirthday('1906', 'kk'), { text: '1906', isFullDate: false });
  assert.deepEqual(formatBirthday('1991-11', 'en'), { text: 'November 1991', isFullDate: true });
  assert.deepEqual(formatBirthday('1991-11-03', 'kk'), { text: '3 қараша 1991', isFullDate: true });
  assert.deepEqual(formatBirthday('1991-11-03', 'en'), { text: 'November 3, 1991', isFullDate: true });
  assert.equal(formatBirthday(undefined, 'kk'), null);
});

test('getRelatives - exposes paternalLine, zhetiAta (max 7), and cousins by side', () => {
  const zharzhan = familyData.find((d) => d.name === 'Жаржан');
  const rel = getRelatives(familyData, zharzhan);
  assert.equal(rel.zhetiAta.length, 7);
  assert.equal(rel.paternalLine[0].name, 'Серік');
  assert.equal(rel.paternalLine[1].name, 'Пермебай');
  assert.ok(rel.paternalLine.length > 7);

  const synthetic = [
    { id: 'gp1', name: 'GP1' },
    { id: 'gp2', name: 'GP2' },
    { id: 'f', name: 'F', fatherId: 'gp1' },
    { id: 'u', name: 'U', fatherId: 'gp1' },
    { id: 'm', name: 'M', gender: 'female', fatherId: 'gp2', spouseOf: 'f' },
    { id: 'a', name: 'A', gender: 'female', fatherId: 'gp2' },
    { id: 'me', name: 'Me', fatherId: 'f', motherId: 'm' },
    { id: 'pc', name: 'PC', fatherId: 'u' },
    { id: 'mc', name: 'MC', motherId: 'a' },
  ];
  const sRel = getRelatives(synthetic, synthetic.find((p) => p.id === 'me'));
  assert.deepEqual(sRel.paternalCousins.map((p) => p.id), ['pc']);
  assert.deepEqual(sRel.maternalCousins.map((p) => p.id), ['mc']);
});
