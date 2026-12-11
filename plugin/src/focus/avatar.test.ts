import { assert, test } from 'orca/testing'
import { DEFAULT_MASCOTS, mascotByName, parseMascots, pictureOf } from './avatar'

test('a bot that names a mascot gets that mascot file; anything else gets none', () => {
  assert.equal(pictureOf({ name: 'X', avatar: 'mascot:H1' }), 'assets/mascots/H1.webp')
  assert.equal(pictureOf({ avatar: 'mascot:R3' }), 'assets/mascots/R3.webp')
  assert.equal(pictureOf({ avatar: 'mascot:../../etc' }), null)
  assert.equal(pictureOf({ avatar: '/Users/me/face.png' }), null)
  assert.equal(pictureOf({}), null)
  assert.equal(pictureOf(null), null)
})

test('the default table gives the six bots their mascots, whatever emoji or case the name has', () => {
  const table = parseMascots(DEFAULT_MASCOTS)
  assert.equal(mascotByName(table, '👑 Bob-bot'), 'assets/mascots/H1.webp')
  assert.equal(mascotByName(table, 'bob bot'), 'assets/mascots/H1.webp')
  assert.equal(mascotByName(table, '감사봇'), 'assets/mascots/N1.webp')
  assert.equal(mascotByName(table, '유튜브봇'), 'assets/mascots/L2.webp')
  assert.equal(mascotByName(table, '야귀봇'), 'assets/mascots/K2.webp')
  assert.equal(mascotByName(table, '비서'), 'assets/mascots/P3.webp')
  assert.equal(mascotByName(table, 'X봇'), 'assets/mascots/H1.webp')
  assert.equal(mascotByName(table, '새봇'), null)
})

test('the table setting: mascot: prefix, comments and bad codes', () => {
  const table = parseMascots('# mine\n새봇 = mascot:R3\n나쁜봇 = ../x\nnoequals\n비서 = Z9')
  assert.equal(mascotByName(table, '새봇'), 'assets/mascots/R3.webp')
  assert.equal(mascotByName(table, '나쁜봇'), null)
  assert.equal(mascotByName(table, '비서'), 'assets/mascots/Z9.webp')
  assert.equal(mascotByName(parseMascots(''), '비서'), null)
})
