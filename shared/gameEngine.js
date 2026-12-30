export function isValidNumber(value) {
  const text = String(value)
  return /^\d{4}$/.test(text) && text[0] !== '0'
}

export function calculateFeedback(secret, guess) {
  if (!isValidNumber(secret) || !isValidNumber(guess)) {
    throw new Error('Secret and guess must be four-digit numbers starting with 1-9')
  }

  const secretText = String(secret)
  const guessText = String(guess)
  let correctPositions = 0
  const secretCounts = Array(10).fill(0)
  const guessCounts = Array(10).fill(0)

  for (let index = 0; index < 4; index += 1) {
    if (secretText[index] === guessText[index]) correctPositions += 1
    secretCounts[Number(secretText[index])] += 1
    guessCounts[Number(guessText[index])] += 1
  }

  const correctDigits = secretCounts.reduce(
    (total, count, digit) => total + Math.min(count, guessCounts[digit]),
    0,
  )

  return { correctDigits, correctPositions }
}

export function parseSpeechFeedback(text) {
  const normalized = String(text).toLower()
  const nums = [...normalized.matchAll(/\b(?:zero|one|two|three|four|[0-4])\b/g)].map((match) => {
    const words = { zero: 0, one: 1, two: 2, three: 3, four: 4 }
    return words[match[0]] ?? Number(match[0])
  })

  const digitMatch = normalized.match(/(zero|one|two|three|four|[0-4])\s+(?:correct\s+)?digits?/)
  const positionMatch = normalized.match(/(zero|one|two|three|four|[0-4])\s+(?:(?:in the )?right|correct)\s+(?:place|position)/)
  const mapWord = (value) => ({ zero: 0, one: 1, two: 2, three: 3, four: 4 }[value] ?? Number(value))

  return {
    correctDigits: digitMatch ? mapWord(digitMatch[1]) : nums[0],
    correctPositions: positionMatch ? mapWord(positionMatch[1]) : nums[1],
  }
}
