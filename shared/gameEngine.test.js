import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateFeedback, isValidNumber } from './gameEngine.js'

const examples = [
  ['1123', '1114', { correctDigits: 2, correctPositions: 2 }],
  ['4271', '1234', { correctDigits: 3, correctPositions: 1 }],
  ['5555', '5155', { correctDigits: 3, correctPositions: 3 }],
  ['1122', '2211', { correctDigits: 4, correctPositions: 0 }],
  ['1234', '1234', { correctDigits: 4, correctPositions: 4 }],
]

for (const [secret, guess, expected] of examples) {
  test(`${secret} vs ${guess}`, () => {
    assert.deepEqual(calculateFeedback(secret, guess), expected)
  })
}

test('validates first digit and exact length', () => {
  assert.equal(isValidNumber('1123'), true)
  assert.equal(isValidNumber('5555'), true)
  assert.equal(isValidNumber('0123'), false)
  assert.equal(isValidNumber('123'), false)
  assert.equal(isValidNumber('12345'), false)
})
