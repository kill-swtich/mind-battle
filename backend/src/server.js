import 'dotenv/config'
import express from 'express'
import http from 'http'
import { Server } from 'socket.io'
import cors from 'cors'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import crypto from 'crypto'
import { calculateFeedback, isValidNumber } from '../../shared/gameEngine.js'

const app = express()
const server = http.createServer(app)
const configuredClientOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5173'
const clientOrigin = /^https?:\/\//.test(configuredClientOrigin)
  ? configuredClientOrigin
  : `https://${configuredClientOrigin}`
const io = new Server(server, { cors: { origin: clientOrigin, methods: ['GET', 'POST'] } })

app.use(helmet())
app.use(cors({ origin: clientOrigin, credentials: true }))
app.use(express.json({ limit: '20kb' }))
app.use('/api', rateLimit({ windowMs: 60_000, max: 120 }))

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'mind-battle' }))

const matchmakingQueue = new Map()
const rooms = new Map()

function makeRoomCode() {
  let code
  do code = crypto.randomInt(1000, 10000).toString()
  while (rooms.has(code))
  return code
}

function publicPlayers(room) {
  return Object.entries(room.players).map(([id, player]) => ({ id, username: player.username, ready: Boolean(player.ready), connected: player.connected }))
}

function nextPlayerId(room, fromId) {
  const ids = Object.keys(room.players).filter((id) => room.players[id].connected && !room.players[id].eliminated)
  if (!ids.length) return null
  const index = ids.indexOf(fromId)
  return ids[(index + 1) % ids.length] || ids[0]
}

io.on('connection', (socket) => {
  socket.on('match:join', ({ username = 'Player' } = {}) => {
    if (matchmakingQueue.has(socket.id)) return
    if (matchmakingQueue.size) {
      const [opponentId, opponent] = matchmakingQueue.entries().next().value
      matchmakingQueue.delete(opponentId)
      const roomCode = makeRoomCode()
      const first = Math.random() < 0.5 ? socket.id : opponentId
      rooms.set(roomCode, { code: roomCode, mode: 'matchmaking', state: 'SECRET_SELECTION', players: { [socket.id]: { username, secret: null, ready: false, connected: true }, [opponentId]: { ...opponent, secret: null, ready: false, connected: true } }, currentTurn: first, currentTarget: nextPlayerId({ players: { [socket.id]: { username, secret: null, ready: false, connected: true }, [opponentId]: { ...opponent, secret: null, ready: false, connected: true } } }, first), guesses: [] })
      socket.join(roomCode)
      io.sockets.sockets.get(opponentId)?.join(roomCode)
      io.to(roomCode).emit('match:found', { roomCode, firstPlayer: first, players: publicPlayers(rooms.get(roomCode)) })
    } else {
      matchmakingQueue.set(socket.id, { username })
      socket.emit('match:searching')
    }
  })

  socket.on('match:cancel', () => matchmakingQueue.delete(socket.id))

  socket.on('room:create', ({ username = 'Player' } = {}) => {
    const code = makeRoomCode()
    rooms.set(code, { code, mode: 'private', state: 'LOBBY', players: { [socket.id]: { username, secret: null, ready: false, connected: true } }, guesses: [], currentTurn: null })
    socket.join(code)
    socket.emit('room:created', { code, players: publicPlayers(rooms.get(code)) })
  })

  socket.on('room:join', ({ code, username = 'Player' }) => {
    const room = rooms.get(String(code).replace(/^MB-/, ''))
    if (!room) return socket.emit('room:error', { message: 'Room not found' })
    if (Object.keys(room.players).length >= 10) return socket.emit('room:error', { message: 'Room is full' })
    if (room.state !== 'LOBBY') return socket.emit('room:error', { message: 'The match has already started' })
    room.players[socket.id] = { username, secret: null, ready: false, connected: true }
    socket.join(room.code)
    const lobby = { code: room.code, players: publicPlayers(room) }
    socket.emit('room:joined', lobby)
    socket.to(room.code).emit('room:joined', lobby)
  })

  socket.on('room:start', ({ roomCode }) => {
    const room = rooms.get(String(roomCode))
    if (!room || room.mode !== 'private' || Object.keys(room.players)[0] !== socket.id) return
    if (Object.keys(room.players).length < 2) return socket.emit('room:error', { message: 'At least two players are required' })
    room.state = 'SECRET_SELECTION'
    io.to(room.code).emit('game:secret-selection', { players: publicPlayers(room) })
  })

  socket.on('game:secret', ({ roomCode, secret }) => {
    const room = rooms.get(String(roomCode))
    if (!room || !room.players[socket.id]) return socket.emit('game:error', { message: 'Room membership invalid' })
    if (!isValidNumber(secret)) return socket.emit('game:error', { message: 'Invalid secret number' })
    room.players[socket.id].secret = String(secret)
    room.players[socket.id].ready = true
    socket.emit('game:secret-ready', { players: publicPlayers(room) })
    const playerIds = Object.keys(room.players).filter((id) => room.players[id].connected)
    if (playerIds.length >= 2 && playerIds.every((id) => room.players[id].secret)) {
      room.state = 'PLAYER_TURN'
      room.currentTurn ||= playerIds[Math.floor(Math.random() * playerIds.length)]
      room.targetByPlayerId = {}
      const targetOffset = crypto.randomInt(1, playerIds.length)
      for (let i = 0; i < playerIds.length; i += 1) {
        room.targetByPlayerId[playerIds[i]] = playerIds[(i + targetOffset) % playerIds.length]
      }
      for (const playerId of playerIds) {
        io.to(playerId).emit('game:started', { currentTurn: room.currentTurn, currentTarget: room.targetByPlayerId[playerId], players: publicPlayers(room) })
      }
    }
  })

  socket.on('game:guess', ({ roomCode, guess, targetId }) => {
    const room = rooms.get(String(roomCode))
    if (!room || room.state !== 'PLAYER_TURN' || room.currentTurn !== socket.id) return socket.emit('game:error', { message: 'Guess is not allowed now' })
    if (!isValidNumber(guess)) return socket.emit('game:error', { message: 'Invalid guess' })
    const resolvedTarget = room.targetByPlayerId?.[socket.id]
    if (!resolvedTarget || resolvedTarget === socket.id || resolvedTarget !== targetId || !room.players[resolvedTarget]?.connected) return socket.emit('game:error', { message: 'Guess is for an unassigned target' })
    room.currentTarget = resolvedTarget
    room.pendingGuess = { playerId: socket.id, targetId: resolvedTarget, guess: String(guess), feedback: null }
    room.state = 'FEEDBACK_PENDING'
    io.to(resolvedTarget).emit('game:feedback-request', { guess: String(guess), guessId: room.pendingGuess })
  })

  socket.on('game:feedback', ({ roomCode, correctDigits, correctPositions }) => {
    const room = rooms.get(String(roomCode))
    if (!room || room.state !== 'FEEDBACK_PENDING' || !room.pendingGuess) return
    const guesserId = room.pendingGuess.playerId
    const targetId = room.pendingGuess.targetId
    if (targetId !== socket.id) return socket.emit('game:error', { message: 'Only the target player may submit feedback' })
    const target = room.players[targetId]
    if (!target?.secret) return
    const verified = calculateFeedback(target.secret, room.pendingGuess.guess)
    if (verified.correctDigits !== Number(correctDigits) || verified.correctPositions !== Number(correctPositions)) return socket.emit('game:error', { message: 'Feedback does not match the secret number' })
    room.pendingGuess.feedback = verified
    room.state = 'FEEDBACK_VERIFIED'
    io.to(room.code).emit('game:feedback-verified', { guesserId, targetId, guess: room.pendingGuess.guess, ...verified })
    if (verified.correctPositions === 4) {
      room.state = 'GAME_OVER'
      room.winner = guesserId
      io.to(room.code).emit('game:over', { winner: room.players[guesserId].username, winnerId: guesserId })
    } else {
      room.currentTurn = nextPlayerId(room, guesserId)
      room.state = 'PLAYER_TURN'
      room.pendingGuess = null
      for (const playerId of Object.keys(room.players)) {
        io.to(playerId).emit('game:turn', { currentTurn: room.currentTurn, currentTarget: room.targetByPlayerId[playerId] })
      }
    }
  })

  socket.on('disconnect', () => {
    matchmakingQueue.delete(socket.id)
    for (const room of rooms.values()) {
      if (!room.players[socket.id]) continue
      room.players[socket.id].connected = false
      io.to(room.code).emit('room:joined', { players: publicPlayers(room) })
    }
  })
})

const port = Number(process.env.PORT || 3001)
server.listen(port, '0.0.0.0', () => console.log(`Mind Battle server listening on http://0.0.0.0:${port}`))
