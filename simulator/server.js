const WebSocket = require('ws')
const AHU = require('./models/AHU')

const PORT = 8080
const wss = new WebSocket.Server({ port: PORT })

// 설비 인스턴스 생성
const equipment = [
  new AHU({ id: 'AHU-01', name: '1호 공조기 (FAB-A)' }),
  new AHU({ id: 'AHU-02', name: '2호 공조기 (FAB-B)' }),
]

// 2호기 초기값을 조금 다르게 설정
equipment[1].tempSP = 18.0
equipment[1].filterDP = 95
equipment[1].fanSpeed = 1420
equipment[1].roomSP = 22.0
equipment[1].roomTemp = 26.5

function broadcast(data) {
  const msg = JSON.stringify(data)
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) client.send(msg)
  })
}

// 1초 간격 시뮬레이션 루프
setInterval(() => {
  equipment.forEach(eq => eq.tick())

  broadcast({
    type: 'tick',
    timestamp: new Date().toISOString(),
    equipment: equipment.map(eq => eq.getState()),
  })
}, 1000)

wss.on('connection', ws => {
  console.log('[WS] 클라이언트 연결됨')

  // 접속 즉시 현재 상태 전송
  ws.send(JSON.stringify({
    type: 'tick',
    timestamp: new Date().toISOString(),
    equipment: equipment.map(eq => eq.getState()),
  }))

  ws.on('message', raw => {
    try {
      const cmd = JSON.parse(raw)
      if (cmd.type === 'scenario') {
        const target = equipment.find(e => e.id === cmd.equipmentId)
        if (target) {
          target.setScenario(cmd.scenario)
          console.log(`[시나리오] ${cmd.equipmentId} → ${cmd.scenario}`)
        }
      } else if (cmd.type === 'setpoint') {
        const target = equipment.find(e => e.id === cmd.equipmentId)
        if (target) {
          target.setRoomSP(cmd.value)
          console.log(`[설정온도] ${cmd.equipmentId} → ${target.roomSP}°C`)
        }
      } else if (cmd.type === 'pid') {
        const target = equipment.find(e => e.id === cmd.equipmentId)
        if (target) {
          target.setPID(cmd.gains)
          console.log(`[PID] ${cmd.equipmentId} → Kp=${target.pid.kp} Ki=${target.pid.ki} Kd=${target.pid.kd}`)
        }
      } else if (cmd.type === 'outdoor') {
        const target = equipment.find(e => e.id === cmd.equipmentId)
        if (target) {
          target.setOutdoorTemp(cmd.value)
          console.log(`[외기온도] ${cmd.equipmentId} → ${target.outdoorTemp}°C`)
        }
      } else if (cmd.type === 'damper') {
        const target = equipment.find(e => e.id === cmd.equipmentId)
        if (target) {
          target.setDampers(cmd.dampers)
          console.log(`[댐퍼] ${cmd.equipmentId} → OA=${Math.round(target.oaDamper*100)}% EA=${Math.round(target.eaDamper*100)}%`)
        }
      }
    } catch (e) {
      console.error('[오류]', e.message)
    }
  })

  ws.on('close', () => console.log('[WS] 클라이언트 연결 해제'))
})

console.log(`✅ NECONSYS 디지털 트윈 시뮬레이터 실행 중 → ws://localhost:${PORT}`)
console.log('   설비:', equipment.map(e => e.name).join(', '))
