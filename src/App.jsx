import { useEffect, useState } from 'react'
import { io } from 'socket.io-client'
import { ArrowLeft, Cpu, Gamepad2, Globe2, History, Home, MapPin, Mic, MicOff, Settings, Share2, Swords, Trophy, Users, Volume2, VolumeX, Wifi } from 'lucide-react'
import { calculateFeedback, isValidNumber } from '../shared/gameEngine.js'

const configuredServerUrl = import.meta.env.VITE_SERVER_URL
const serverUrl = configuredServerUrl
  ? (/^https?:\/\//.test(configuredServerUrl) ? configuredServerUrl : `https://${configuredServerUrl}`)
  : `http://${window.location.hostname}:3001`

const modes = [
  { id: 'online', title: 'Random Match', subtitle: 'Find a rival worldwide', icon: Globe2, color: 'cyan', tag: 'LIVE' },
  { id: 'nearby', title: 'Nearby Friend', subtitle: 'Two devices on local Wi-Fi', icon: MapPin, color: 'violet', tag: 'OFFLINE' },
  { id: 'cpu', title: 'Play vs CPU', subtitle: 'Three levels of challenge', icon: Cpu, color: 'green', tag: 'SOLO' },
  { id: 'room', title: 'Private Room', subtitle: 'Create or join a code', icon: Users, color: 'pink', tag: 'PRIVATE' },
]

function App() {
  const roomParam = new URLSearchParams(window.location.search).get('room')
  const [screen, setScreen] = useState(roomParam ? 'room' : 'home')
  const [muted, setMuted] = useState(false)
  const username = localStorage.getItem('mindbattle-name') || 'Nova'

  return <div className="app-shell">
    <aside className="rail">
      <button className="brand-mark" onClick={() => setScreen('home')} aria-label="Home"><Swords size={22} /></button>
      <nav>
        <button className={screen === 'home' ? 'active' : ''} onClick={() => setScreen('home')} title="Home"><Home size={20} /></button>
        <button onClick={() => setScreen('history')} title="Previous matches"><History size={20} /></button>
        <button onClick={() => setScreen('settings')} title="Settings"><Settings size={20} /></button>
      </nav>
      <button className="avatar" title={username}>{username[0]}</button>
    </aside>
    <main>
      {screen === 'home' && <HomeScreen username={username} open={(mode) => setScreen(mode.id)} />}
      {screen === 'nearby' && <NearbyScreen onBack={() => setScreen('home')} />}
      {screen === 'cpu' && <CpuScreen onBack={() => setScreen('home')} />}
      {screen === 'online' && <OnlineScreen onBack={() => setScreen('home')} />}
      {screen === 'room' && <RoomScreen initialRoom={roomParam} onBack={() => setScreen('home')} />}
      {screen === 'history' && <InfoScreen title="Previous matches" onBack={() => setScreen('home')} />}
      {screen === 'settings' && <SettingsScreen muted={muted} setMuted={setMuted} onBack={() => setScreen('home')} />}
    </main>
  </div>
}

function HomeScreen({ username, open }) {
  return <div className="home-screen">
    <header className="topbar"><div><span className="eyebrow">PLAYGROUND</span><h1>Choose your battle</h1></div><div className="profile-chip"><span className="status-dot" /><div><strong>{username}</strong><small>Rookie · 1,200 XP</small></div></div></header>
    <section className="mode-grid">
      {modes.map(({ id, title, subtitle, icon: Icon, color, tag }) => <button key={id} className={`mode-card ${color}`} onClick={() => open({ id })}><span className="card-tag">{tag}</span><div className="card-icon"><Icon size={30} /></div><div><h2>{title}</h2><p>{subtitle}</p></div><span className="card-arrow">→</span></button>)}
    </section>
    <section className="quick-row"><div className="stat-panel"><div className="stat"><strong>12</strong><span>Games played</span></div><div className="stat"><strong>58%</strong><span>Win rate</span></div><div className="stat"><strong>5.2</strong><span>Avg. guesses</span></div></div><button className="how-card" onClick={() => alert('Guess your opponent’s secret 4-digit number. Digits and positions are counted separately.')}><Gamepad2 size={22} /><div><strong>How to play</strong><span>Learn the battle rules</span></div></button></section>
  </div>
}

function NumberPad({ label, value, onChange, disabled = false, hidden = false }) {
  return <div className="number-entry"><label>{label}</label><input inputMode="numeric" maxLength={4} value={value} disabled={disabled} type={hidden ? 'password' : 'text'} placeholder="1XXX" onChange={(event) => onChange(event.target.value.replace(/[^0-9]/g, '').slice(0, 4))} /></div>
}

function GameBoard({ title, firstName, secondName, secret, opponentSecret, cpu = false, difficulty = 'Medium', onExit }) {
  const [guess, setGuess] = useState('')
  const [turn, setTurn] = useState('you')
  const [history, setHistory] = useState([])
  const [cpuHistory, setCpuHistory] = useState([])
  const [feedback, setFeedback] = useState(null)
  const [winner, setWinner] = useState(null)
  const [micEnabled, setMicEnabled] = useState(false)
  const [micStream, setMicStream] = useState(null)
  const [speakerEnabled, setSpeakerEnabled] = useState(true)
  const [voiceStatus, setVoiceStatus] = useState('Voice off')
  const [candidates, setCandidates] = useState(() => Array.from({ length: 9000 }, (_, i) => i + 1000).filter(isValidNumber))

  useEffect(() => () => micStream?.getTracks().forEach((track) => track.stop()), [micStream])

  const toggleMicrophone = async () => {
    if (micEnabled) {
      micStream?.getTracks().forEach((track) => track.stop())
      setMicStream(null)
      setMicEnabled(false)
      setVoiceStatus('Microphone muted')
      return
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceStatus('Microphone unavailable')
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      setMicStream(stream)
      setMicEnabled(true)
      setVoiceStatus('Microphone live')
    } catch (error) {
      setVoiceStatus(error.name === 'NotAllowedError' ? 'Permission denied' : 'Microphone unavailable')
    }
  }

  useEffect(() => {
    if (!cpu || turn !== 'cpu' || winner) return
    const timer = setTimeout(() => {
      let cpuGuess
      if (difficulty === 'Easy') cpuGuess = String(Math.floor(1000 + Math.random() * 9000))
      else cpuGuess = String(candidates[Math.floor(Math.random() * candidates.length)])
      const result = calculateFeedback(secret, cpuGuess)
      setCpuHistory((items) => [...items, { guess: cpuGuess, ...result }])
      if (result.correctPositions === 4) setWinner(secondName)
      setCandidates((pool) => pool.filter((candidate) => {
        const resultForCandidate = calculateFeedback(candidate, cpuGuess)
        return resultForCandidate.correctDigits === result.correctDigits && resultForCandidate.correctPositions === result.correctPositions
      }))
      setTurn('you')
    }, 900)
    return () => clearTimeout(timer)
  }, [cpu, turn, winner, secret, candidates, difficulty, secondName])

  const submit = () => {
    if (!isValidNumber(guess) || turn !== 'you' || winner) return
    const result = calculateFeedback(opponentSecret, guess)
    setFeedback(result)
    setHistory((items) => [...items, { guess, ...result }])
    if (result.correctPositions === 4) setWinner(firstName)
    else if (cpu) setTurn('cpu')
    setGuess('')
  }

  return <div className="game-screen"><header className="game-header"><button className="icon-button" onClick={onExit} aria-label="Go back"><ArrowLeft size={20} /></button><div><span className="eyebrow">{title}</span><strong>{winner ? 'Match complete' : turn === 'you' ? 'Your turn' : `${secondName} is thinking`}</strong></div><div className="voice-controls" aria-label="Voice controls"><button className={`voice-button ${micEnabled ? 'active' : ''}`} onClick={toggleMicrophone} title={micEnabled ? 'Mute microphone' : 'Enable microphone'} aria-label={micEnabled ? 'Mute microphone' : 'Enable microphone'}>{micEnabled ? <Mic size={18} /> : <MicOff size={18} />}</button><button className={`voice-button ${speakerEnabled ? 'active' : ''}`} onClick={() => { setSpeakerEnabled((enabled) => !enabled); setVoiceStatus(speakerEnabled ? 'Speaker muted' : 'Speaker on') }} title={speakerEnabled ? 'Mute speaker' : 'Enable speaker'} aria-label={speakerEnabled ? 'Mute speaker' : 'Enable speaker'}>{speakerEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}</button></div></header>
    <div className="voice-status"><span className={micEnabled ? 'live' : ''} />{voiceStatus}</div>
    <div className="arena"><aside className="players-panel"><PlayerCard name={firstName} active={turn === 'you'} score={history.length} /><div className="versus">VS</div><PlayerCard name={secondName} active={turn === 'cpu'} score={cpuHistory.length} cpu={cpu} /></aside>
      <section className="play-panel">{winner ? <div className="winner-banner"><Trophy size={32} /><strong>{winner} wins</strong><button onClick={onExit}>Return home</button></div> : <><div className="turn-line"><span className={turn === 'you' ? 'pulse' : ''} />{turn === 'you' ? 'Submit your guess' : 'Waiting for opponent'}</div><div className="guess-row"><NumberPad label="Four-digit guess" value={guess} onChange={setGuess} disabled={turn !== 'you'} /><button className="submit-button" onClick={submit} disabled={turn !== 'you' || !isValidNumber(guess)}>Submit guess</button></div>{feedback && <div className="feedback-strip"><span><strong>{feedback.correctDigits}</strong> correct digits</span><span><strong>{feedback.correctPositions}</strong> correct positions</span></div>}</>}</section>
      <aside className="history-panel"><h3>Guess history</h3><div className="history-head"><span>Turn</span><span>Guess</span><span>Digits</span><span>Place</span></div>{history.map((item, index) => <div className="history-row" key={`${item.guess}-${index}`}><span>{index + 1}</span><strong>{item.guess}</strong><span>{item.correctDigits}</span><span>{item.correctPositions}</span></div>)}{!history.length && <p className="empty-history">No guesses yet</p>}</aside>
    </div>
  </div>
}

function PlayerCard({ name, active, score, cpu = false }) { return <div className={`player-card ${active ? 'active' : ''}`}><div className="player-avatar">{cpu ? <Cpu size={20} /> : name[0]}</div><div><strong>{name}</strong><small>{active ? 'Playing now' : 'Waiting'}</small></div><b>{score}</b></div> }

function NearbyScreen({ onBack }) {
  return <ScreenHeader title="Nearby Friend" onBack={onBack}><div className="setup-card wide"><div className="qr-placeholder"><Wifi size={44}/><strong>Two-device local battle</strong><p>Start the app on the host device and open this address from a second device connected to the same Wi-Fi network.</p></div><code className="address-code">http://{window.location.hostname}:5173</code><button className="secondary-button" onClick={onBack}>Return to game modes</button></div></ScreenHeader>
}

function CpuScreen({ onBack }) {
  const [difficulty, setDifficulty] = useState('Medium')
  const [secret, setSecret] = useState('')
  const [started, setStarted] = useState(false)
  const [cpuSecret] = useState(() => String(Math.floor(1000 + Math.random() * 9000)))
  if (started) return <GameBoard title={`${difficulty} CPU battle`} firstName="You" secondName="CPU" secret={secret} opponentSecret={cpuSecret} cpu difficulty={difficulty} onExit={onBack} />
  return <ScreenHeader title="Play Against CPU" onBack={onBack}><div className="setup-card"><h2>Set your secret</h2><NumberPad label="Your 4-digit number" value={secret} onChange={setSecret} hidden /><div className="difficulty"><span>Difficulty</span>{['Easy', 'Medium', 'Hard'].map((level) => <button key={level} className={difficulty === level ? 'active' : ''} onClick={() => setDifficulty(level)}>{level}</button>)}</div><button className="primary-button" disabled={!isValidNumber(secret)} onClick={() => setStarted(true)}>Start vs CPU</button></div></ScreenHeader>
}

function OnlineScreen({ onBack }) {
  const [status, setStatus] = useState('idle')
  const [socket, setSocket] = useState(null)
  const [roomCode, setRoomCode] = useState('')
  const [players, setPlayers] = useState([])
  const [secret, setSecret] = useState('')
  const [guess, setGuess] = useState('')
  const [currentTurn, setCurrentTurn] = useState(null)
  const [currentTarget, setCurrentTarget] = useState(null)
  const [history, setHistory] = useState([])
  const [pendingGuess, setPendingGuess] = useState(null)
  const [winner, setWinner] = useState(null)
  const username = localStorage.getItem('mindbattle-name') || 'Nova'

  useEffect(() => () => socket?.disconnect(), [socket])

  const joinMatchmaking = () => {
    setStatus('searching')
    const nextSocket = io(serverUrl, { transports: ['polling', 'websocket'], reconnection: true, reconnectionAttempts: 5 })
    setSocket(nextSocket)
    const join = () => nextSocket.emit('match:join', { username })
    nextSocket.on('connect', join)
    nextSocket.on('match:searching', () => setStatus('searching'))
    nextSocket.on('match:found', ({ roomCode: code, firstPlayer, players: roomPlayers }) => {
      setRoomCode(code)
      setCurrentTurn(firstPlayer)
      setPlayers(roomPlayers)
      setStatus('secret')
    })
    nextSocket.on('room:joined', ({ players: roomPlayers }) => setPlayers(roomPlayers))
    nextSocket.on('game:started', ({ currentTurn: turn, currentTarget: target, players: roomPlayers }) => {
      setCurrentTurn(turn)
      setCurrentTarget(target)
      setPlayers(roomPlayers)
      setStatus('playing')
    })
    nextSocket.on('game:turn', ({ currentTurn: turn, currentTarget: target }) => {
      setCurrentTurn(turn)
      setCurrentTarget(target)
    })
    nextSocket.on('game:feedback-request', ({ guess: incomingGuess, guessId }) => setPendingGuess({ guess: incomingGuess, guessId }))
    nextSocket.on('game:feedback-verified', (feedback) => setHistory((items) => [...items, feedback]))
    nextSocket.on('game:over', ({ winner: matchWinner }) => setWinner(matchWinner))
    nextSocket.on('game:error', ({ message }) => alert(message))
    nextSocket.on('connect_error', () => alert('Could not connect to the game server'))
  }

  useEffect(() => {
    if (!pendingGuess || !socket || !roomCode) return
    const result = calculateFeedback(secret, pendingGuess.guess)
    socket.emit('game:feedback', { roomCode, correctDigits: result.correctDigits, correctPositions: result.correctPositions })
    setPendingGuess(null)
  }, [pendingGuess, socket, roomCode, secret])

  const submitSecret = () => {
    if (isValidNumber(secret)) socket?.emit('game:secret', { roomCode, secret })
  }

  const submitGuess = () => {
    if (!isValidNumber(guess) || !socket) return
    socket.emit('game:guess', { roomCode, guess, targetId: currentTarget })
    setGuess('')
  }

  const targetName = players.find((player) => player.id === currentTarget)?.username || 'Opponent'

  return <ScreenHeader title="Random Matchmaking" onBack={onBack}><div className="setup-card centered">
    {status === 'idle' && <><div className="match-icon"><Globe2 size={38}/></div><h2>Find a random rival</h2><p>Multiple 1-v-1 matches can run at the same time.</p><button className="primary-button" onClick={joinMatchmaking}>Join matchmaking</button></>}
    {status === 'searching' && <><div className="search-radar"><span/><span/><span/></div><h2>Searching for opponent...</h2><button className="secondary-button" onClick={() => { socket?.disconnect(); setSocket(null); setStatus('idle') }}>Cancel matchmaking</button></>}
    {status === 'secret' && <><Trophy size={42}/><h2>Opponent found</h2><NumberPad label="Set your secret number" value={secret} onChange={setSecret} hidden /><button className="primary-button" disabled={!isValidNumber(secret)} onClick={submitSecret}>Lock secret</button></>}
    {status === 'playing' && !winner && <><h2>{socket?.id === currentTurn ? `Your turn against ${targetName}` : `Waiting for ${targetName}`}</h2><NumberPad label="Four-digit guess" value={guess} onChange={setGuess} disabled={socket?.id !== currentTurn} /><button className="primary-button" disabled={socket?.id !== currentTurn || !isValidNumber(guess)} onClick={submitGuess}>Submit guess</button><MultiplayerGuessTables history={history} players={players} currentPlayerId={socket?.id} /></>}
    {winner && <><Trophy size={42}/><h2>{winner} wins</h2><button className="primary-button" onClick={onBack}>Return home</button></>}
  </div></ScreenHeader>
}

function RoomScreen({ onBack, initialRoom = '' }) {
  const [socket, setSocket] = useState(null)
  const [roomCode, setRoomCode] = useState('')
  const [joinCode, setJoinCode] = useState(initialRoom ? initialRoom.replace(/^MB-?/i, '').replace(/[^0-9]/g, '').slice(0, 4) : '')
  const [players, setPlayers] = useState([])
  const [secret, setSecret] = useState('')
  const [guess, setGuess] = useState('')
  const [phase, setPhase] = useState('menu')
  const [currentTurn, setCurrentTurn] = useState(null)
  const [currentTarget, setCurrentTarget] = useState(null)
  const [pendingGuess, setPendingGuess] = useState(null)
  const [winner, setWinner] = useState(null)
  const [history, setHistory] = useState([])
  const [displayName, setDisplayName] = useState(initialRoom ? '' : localStorage.getItem('mindbattle-name') || 'Nova')
  const [nameEntered, setNameEntered] = useState(!initialRoom)
  const username = displayName.trim() || 'Nova'

  const connect = (playerName = username) => {
    const nextSocket = io(serverUrl, { transports: ['polling', 'websocket'], reconnection: true, reconnectionAttempts: 5 })
    setSocket(nextSocket)
    nextSocket.on('room:created', ({ code, players: roomPlayers }) => {
      setRoomCode(code)
      setPlayers(roomPlayers)
      setPhase('lobby')
    })
    nextSocket.on('room:joined', ({ code, players: roomPlayers }) => {
      if (code) setRoomCode(code)
      setPlayers(roomPlayers)
      setPhase('lobby')
    })
    nextSocket.on('room:error', ({ message }) => alert(message))
    nextSocket.on('game:error', ({ message }) => alert(message))
    nextSocket.on('game:secret-selection', () => setPhase('secret'))
    nextSocket.on('game:secret-ready', () => setPhase('waiting'))
    nextSocket.on('game:started', ({ currentTurn: turn, currentTarget: target, players: roomPlayers }) => {
      setCurrentTurn(turn)
      setCurrentTarget(target)
      setPlayers(roomPlayers)
      setPhase('playing')
    })
    nextSocket.on('game:turn', ({ currentTurn: turn, currentTarget: target }) => {
      setCurrentTurn(turn)
      setCurrentTarget(target)
    })
    nextSocket.on('game:feedback-request', ({ guess: incomingGuess, guessId }) => setPendingGuess({ guess: incomingGuess, guessId }))
    nextSocket.on('game:feedback-verified', (feedback) => setHistory((items) => [...items, feedback]))
    nextSocket.on('game:over', ({ winner: matchWinner }) => setWinner(matchWinner))
    nextSocket.on('connect_error', () => alert('Could not connect to the game server'))
    return nextSocket
  }

  useEffect(() => () => socket?.disconnect(), [socket])

  useEffect(() => {
    if (!pendingGuess || !socket || !roomCode) return
    const result = calculateFeedback(secret, pendingGuess.guess)
    socket.emit('game:feedback', { roomCode, correctDigits: result.correctDigits, correctPositions: result.correctPositions })
    setPendingGuess(null)
  }, [pendingGuess, socket, roomCode, secret])

  const createRoom = () => {
    const nextSocket = socket || connect()
    nextSocket.on('connect', () => nextSocket.emit('room:create', { username }))
    if (nextSocket.connected) nextSocket.emit('room:create', { username })
  }

  const joinRoom = () => {
    if (!/^\d{4}$/.test(joinCode)) return
    const nextSocket = socket || connect()
    const join = () => nextSocket.emit('room:join', { code: joinCode, username })
    nextSocket.on('connect', join)
    if (nextSocket.connected) join()
  }

  const joinInvitedRoom = () => {
    if (!displayName.trim()) return
    const invitedCode = initialRoom.replace(/^MB-?/i, '').replace(/[^0-9]/g, '').slice(0, 4)
    if (!/^\d{4}$/.test(invitedCode)) return
    localStorage.setItem('mindbattle-name', displayName.trim())
    setNameEntered(true)
    const nextSocket = socket || connect(displayName.trim())
    const join = () => nextSocket.emit('room:join', { code: invitedCode, username: displayName.trim() })
    nextSocket.on('connect', join)
    if (nextSocket.connected) join()
  }

  const startRoom = () => socket?.emit('room:start', { roomCode })
  const lockSecret = () => isValidNumber(secret) && socket?.emit('game:secret', { roomCode, secret })
  const submitGuess = () => {
    if (!isValidNumber(guess) || !socket) return
    socket.emit('game:guess', { roomCode, guess, targetId: currentTarget })
    setGuess('')
  }

  const isHost = players[0]?.id === socket?.id
  const targetName = players.find((player) => player.id === currentTarget)?.username || 'another player'

  return <ScreenHeader title="Private Room" onBack={onBack}><div className="room-layout">
    {initialRoom && !nameEntered && <div className="setup-card"><span className="eyebrow">PRIVATE INVITE</span><h2>What is your name?</h2><input className="code-input" value={displayName} onChange={(event) => setDisplayName(event.target.value.slice(0, 24))} placeholder="Enter your name" autoFocus /><button className="primary-button" disabled={!displayName.trim()} onClick={joinInvitedRoom}>Join room</button></div>}
    {nameEntered && phase === 'menu' && <><div className="setup-card"><span className="eyebrow">HOST A ROOM</span><h2>Create a private battle</h2><p>Invite up to nine friends with a unique code.</p><button className="primary-button" onClick={createRoom}>Create room</button></div><div className="setup-card"><span className="eyebrow">JOIN A ROOM</span><h2>Enter room code</h2><input className="code-input" inputMode="numeric" maxLength={4} value={joinCode} onChange={(event) => setJoinCode(event.target.value.replace(/[^0-9]/g, '').slice(0, 4))} placeholder="1234" /><button className="secondary-button" disabled={!/^\d{4}$/.test(joinCode)} onClick={joinRoom}>Join room</button></div></>}
    {phase === 'lobby' && <div className="setup-card room-code"><span>ROOM CODE</span><strong>{roomCode}</strong><button onClick={() => navigator.clipboard?.writeText(`${window.location.origin}/?room=${roomCode}`)}><Share2 size={16}/> Copy invite link</button><h2>Players ({players.length}/10)</h2>{players.map((player) => <p key={player.id}>{player.username}{player.connected ? '' : ' (offline)'}</p>)}{isHost && <button className="primary-button" onClick={startRoom}>Start match</button>}</div>}
    {phase === 'secret' && <div className="setup-card"><h2>Set your secret</h2><NumberPad label="Four-digit number" value={secret} onChange={setSecret} hidden /><button className="primary-button" disabled={!isValidNumber(secret)} onClick={lockSecret}>Lock secret</button></div>}
    {phase === 'waiting' && <div className="setup-card"><h2>Secret locked</h2><p>Waiting for the other players to lock their secrets.</p></div>}
    {phase === 'playing' && !winner && <div className="setup-card multiplayer-play"><h2>{socket?.id === currentTurn ? `Your turn against ${targetName}` : `Waiting for ${targetName}`}</h2><NumberPad label="Four-digit guess" value={guess} onChange={setGuess} disabled={socket?.id !== currentTurn} /><button className="primary-button" disabled={socket?.id !== currentTurn || !isValidNumber(guess)} onClick={submitGuess}>Submit guess</button><MultiplayerGuessTables history={history} players={players} currentPlayerId={socket?.id} /></div>}
    {winner && <div className="setup-card"><Trophy size={42}/><h2>{winner} wins</h2><button className="primary-button" onClick={onBack}>Return home</button></div>}
  </div></ScreenHeader>
}

function MultiplayerGuessTables({ history, players, currentPlayerId }) {
  const nameFor = (id) => players.find((player) => player.id === id)?.username || 'Player'
  const myGuesses = history.filter((item) => item.guesserId === currentPlayerId)
  const againstMySecret = history.filter((item) => item.targetId === currentPlayerId)
  const tableHead = <div className="party-history-head"><span>Player / Guess</span><span>Digits</span><span>Place</span></div>
  return <div className="party-history-grid">
    <div className="history-panel multiplayer-history">
      <h3>My guesses</h3>
      {tableHead}
      {myGuesses.map((item, index) => <div className="party-history-row" key={`mine-${item.guess}-${index}`}><strong>{nameFor(item.targetId)} · {item.guess}</strong><span>{item.correctDigits}</span><span>{item.correctPositions}</span></div>)}
      {!myGuesses.length && <p className="empty-history">No guesses yet</p>}
    </div>
    <div className="history-panel multiplayer-history">
      <h3>Guesses against my secret</h3>
      {tableHead}
      {againstMySecret.map((item, index) => <div className="party-history-row" key={`against-${item.guess}-${index}`}><strong>{nameFor(item.guesserId)} · {item.guess}</strong><span>{item.correctDigits}</span><span>{item.correctPositions}</span></div>)}
      {!againstMySecret.length && <p className="empty-history">No guesses yet</p>}
    </div>
  </div>
}

function ScreenHeader({ title, onBack, children }) { return <div className="sub-screen"><header className="game-header"><button className="icon-button" onClick={onBack}><ArrowLeft size={20} /></button><div><span className="eyebrow">MIND BATTLE</span><strong>{title}</strong></div></header>{children}</div> }
function InfoScreen({ title, onBack }) { return <ScreenHeader title={title} onBack={onBack}><div className="setup-card"><History size={32}/><h2>No matches yet</h2><p>Your completed battles will appear here.</p></div></ScreenHeader> }
function SettingsScreen({ muted, setMuted, onBack }) { return <ScreenHeader title="Settings" onBack={onBack}><div className="setup-card settings-card"><label><span><strong>Microphone</strong><small>Enable voice controls</small></span><button className={`toggle ${muted ? '' : 'on'}`} onClick={() => setMuted(!muted)}>{muted ? <MicOff size={16}/> : <Mic size={16}/>}</button></label></div></ScreenHeader> }

export default App
