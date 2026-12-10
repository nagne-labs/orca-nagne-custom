import { assert, test } from 'orca/testing'
import { pictureOf } from './avatar'

test('a bot that names a mascot gets that mascot file; anything else gets none', () => {
  assert.equal(pictureOf({ name: 'X', avatar: 'mascot:H1' }), 'assets/mascots/H1.png')
  assert.equal(pictureOf({ avatar: 'mascot:R3' }), 'assets/mascots/R3.png')
  assert.equal(pictureOf({ avatar: 'mascot:../../etc' }), null)
  assert.equal(pictureOf({ avatar: '/Users/me/face.png' }), null)
  assert.equal(pictureOf({}), null)
  assert.equal(pictureOf(null), null)
})
