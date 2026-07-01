class AHU {
  constructor({ id, name }) {
    this.id = id
    this.name = name
    this.scenario = 'normal'
    this.scenarioTimer = 0

    // 현재 측정값
    this.supplyTemp = 17.0      // 급기 온도 (°C)
    this.returnTemp = 23.0      // 환기 온도 (°C)
    this.supplyHumidity = 50.0  // 급기 습도 (%RH)
    this.filterDP = 80.0        // 필터 차압 (Pa)
    this.fanSpeed = 1450        // 팬 속도 (RPM)
    this.coolValve = 40.0       // 냉각 밸브 개도 (%)
    this.heatValve = 0.0        // 가열 밸브 개도 (%)
    this.airflow = 12000        // 풍량 (CMH)
    this.runStatus = true

    // 설정값 (Setpoint)
    this.tempSP = 17.0
    this.humiditySP = 50.0

    // 실내(사무실) 상태
    this.roomTemp = 25.5     // 현재 실내 온도 (°C)
    this.roomSP   = 23.0     // 실내 목표 온도 (사용자 설정값)

    // PID 제어기 (실내 목표온도 추종)
    this.pid = { kp: 3.5, ki: 0.25, kd: 0.8 }
    this._pidIntegral = 0
    this._pidPrevErr  = 0

    // 외기 / 댐퍼 / 혼합공기
    this.outdoorTemp = 30.0   // 외기 온도 (°C, 설정 가능 — 외기 온도센서)
    this.oaDamper = 0.3       // 외기댐퍼 개도 (0~1)
    this.raDamper = 0.7       // 환기댐퍼 개도 (0~1) — 환기 중 "외부 배기" 비율 (나머지는 재순환)
    this.eaDamper = 1.0       // 배기댐퍼(릴리프) 개도 (0~1)
    this.mixedTemp = 25.0     // 혼합공기 온도 (외기+환기 혼합, 계산값)

    // 알람 정의
    this.alarmDefs = {
      supplyTempHigh: { limit: 20.0,  dir: 'high', msg: '급기온도 고온 알람' },
      supplyTempLow:  { limit: 15.0,  dir: 'low',  msg: '급기온도 저온 알람' },
      humidityHigh:   { limit: 62.0,  dir: 'high', msg: '급기습도 고습 알람' },
      humidityLow:    { limit: 38.0,  dir: 'low',  msg: '급기습도 저습 알람' },
      filterDPHigh:   { limit: 150.0, dir: 'high', msg: '필터 차압 이상 알람' },
      fanFault:       { limit: 500,   dir: 'low',  msg: '팬 이상 알람' },
      roomTempHigh:   { limit: 28.0,  dir: 'high', msg: '실내 고온 알람' },
      roomTempLow:    { limit: 18.0,  dir: 'low',  msg: '실내 저온 알람' },
    }
    this.alarmState = {}
    Object.keys(this.alarmDefs).forEach(k => { this.alarmState[k] = false })
    this.alarmHistory = []
  }

  _noise(amp = 1) { return (Math.random() - 0.5) * amp }
  _clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)) }

  tick() {
    this.scenarioTimer++
    this._updateMixing()
    switch (this.scenario) {
      case 'filter_clog':    this._filterClog();    break
      case 'cooling_fail':   this._coolingFail();   break
      case 'fan_fault':      this._fanFault();      break
      case 'humidity_high':  this._humidityHigh();  break
      default:               this._normal();        break
    }
    this._updateRoom()
    this._checkAlarms()
  }

  _normal() {
    // 실내 목표온도(roomSP)에 맞춰 급기온도·밸브를 제어
    this._controlToRoomSP()
    this.supplyHumidity = this._clamp(this.supplyHumidity + (this.humiditySP - this.supplyHumidity) * 0.05 + this._noise(0.4), 47, 53)
    this.filterDP       = this._clamp(this.filterDP + this._noise(1.5), 72, 92)
    this.fanSpeed       = this._clamp(this.fanSpeed + this._noise(8), 1440, 1460)
    this.airflow        = this._clamp(this.airflow + this._noise(40), 11800, 12200)
    this.runStatus      = true
  }

  // 실내 목표온도 추종 PID 제어
  // err(실온-목표)가 +면 더움 → 급기온도를 낮춰 냉방, -면 높여 난방
  // u = Kp·e + Ki·∫e + Kd·de/dt  →  목표급기온도 = roomSP - u
  _controlToRoomSP() {
    const dt = 1 // tick = 1초
    const err = this.roomTemp - this.roomSP
    this._pidIntegral = this._clamp(this._pidIntegral + err * dt, -40, 40) // anti-windup
    const deriv = (err - this._pidPrevErr) / dt
    this._pidPrevErr = err

    const u = this.pid.kp * err + this.pid.ki * this._pidIntegral + this.pid.kd * deriv
    const targetSupply = this._clamp(this.roomSP - u, 12, 30)
    this.supplyTemp = this._clamp(this.supplyTemp + (targetSupply - this.supplyTemp) * 0.3 + this._noise(0.06), 11, 32)

    // 밸브 개도: 혼합공기(mixedTemp)를 급기온도까지 냉/난방하는 부하
    // → 외기온도/외기댐퍼에 따라 부하가 달라짐
    if (this.supplyTemp < this.mixedTemp - 0.3) {
      this.coolValve = this._clamp((this.mixedTemp - this.supplyTemp) * 9, 0, 100)
      this.heatValve = this._clamp(this.heatValve - 3, 0, 100)
    } else if (this.supplyTemp > this.mixedTemp + 0.3) {
      this.heatValve = this._clamp((this.supplyTemp - this.mixedTemp) * 9, 0, 100)
      this.coolValve = this._clamp(this.coolValve - 3, 0, 100)
    }
  }

  // 혼합공기 온도 = 외기 + 환기 혼합 (외기댐퍼 개도 = 외기 비율)
  _updateMixing() {
    const oaFrac = this._clamp(this.oaDamper, 0, 1)
    this.mixedTemp = oaFrac * this.outdoorTemp + (1 - oaFrac) * this.returnTemp
  }

  // 실내 열수지: 지속 열부하(사람/장비/외기) vs 급기에 의한 냉·난방
  // 급기 효과는 풍량에 비례 → 팬 정지/풍량 감소 시 제어력 상실
  _updateRoom() {
    const occupancyLoad = 0.045   // 실내 열부하 (실온 상승 압력, °C/s)
    const airEffect = (this.supplyTemp - this.roomTemp) * 0.015 * (this.airflow / 12000)
    this.roomTemp   = this._clamp(this.roomTemp + occupancyLoad + airEffect + this._noise(0.03), 15, 40)
    // 환기(리턴) 온도 = 실내 공기가 되돌아온 것 ≈ 실온
    this.returnTemp = this._clamp(this.roomTemp + this._noise(0.15), 14, 40)
  }

  _filterClog() {
    // 필터 차압 서서히 상승, 풍량 감소
    this.filterDP       = Math.min(220, this.filterDP + 0.4 + this._noise(0.1))
    this.airflow        = Math.max(8500, this.airflow - 8)
    this.supplyTemp     = this._clamp(this.supplyTemp + 0.02 + this._noise(0.15), 15, 22)
    this.supplyHumidity = this._clamp(this.supplyHumidity + this._noise(0.4), 47, 55)
    this.fanSpeed       = this._clamp(this.fanSpeed + this._noise(12), 1430, 1470)
    this.returnTemp     = this._clamp(this.returnTemp + this._noise(0.1), 22.5, 23.5)
    this.coolValve      = this._clamp(this.coolValve + this._noise(0.5), 35, 45)
  }

  _coolingFail() {
    // 냉각 능력 상실 → 급기온도 상승
    this.coolValve      = Math.max(0, this.coolValve - 0.5)
    this.supplyTemp     = Math.min(26, this.supplyTemp + 0.15 + this._noise(0.1))
    this.returnTemp     = Math.min(28, this.returnTemp + 0.08)
    this.filterDP       = this._clamp(this.filterDP + this._noise(1.5), 72, 92)
    this.fanSpeed       = this._clamp(this.fanSpeed + this._noise(8), 1440, 1460)
    this.supplyHumidity = this._clamp(this.supplyHumidity + this._noise(0.4), 47, 55)
    this.airflow        = this._clamp(this.airflow + this._noise(40), 11800, 12200)
  }

  _fanFault() {
    // 팬 속도 급감
    this.fanSpeed  = Math.max(0, this.fanSpeed - 80)
    this.airflow   = Math.max(0, this.airflow - 500)
    if (this.fanSpeed < 100) {
      this.runStatus = false
      this.airflow   = 0
    }
    this.supplyTemp     = this._clamp(this.supplyTemp + this._noise(0.1), 14, 26)
    this.supplyHumidity = this._clamp(this.supplyHumidity + this._noise(0.3), 45, 55)
    this.filterDP       = this._clamp(this.filterDP + this._noise(1), 70, 90)
  }

  _humidityHigh() {
    // 습도 서서히 상승
    this.supplyHumidity = Math.min(72, this.supplyHumidity + 0.25 + this._noise(0.15))
    this.supplyTemp     = this._clamp(this.supplyTemp + this._noise(0.15), 16.5, 17.5)
    this.filterDP       = this._clamp(this.filterDP + this._noise(1.5), 72, 92)
    this.fanSpeed       = this._clamp(this.fanSpeed + this._noise(8), 1440, 1460)
    this.returnTemp     = this._clamp(this.returnTemp + this._noise(0.1), 22.5, 23.5)
    this.coolValve      = this._clamp(this.coolValve + this._noise(0.5), 35, 45)
    this.airflow        = this._clamp(this.airflow + this._noise(40), 11800, 12200)
  }

  _checkAlarms() {
    const checks = {
      supplyTempHigh: this.supplyTemp > this.alarmDefs.supplyTempHigh.limit,
      supplyTempLow:  this.supplyTemp < this.alarmDefs.supplyTempLow.limit,
      humidityHigh:   this.supplyHumidity > this.alarmDefs.humidityHigh.limit,
      humidityLow:    this.supplyHumidity < this.alarmDefs.humidityLow.limit,
      filterDPHigh:   this.filterDP > this.alarmDefs.filterDPHigh.limit,
      fanFault:       this.runStatus && this.fanSpeed < this.alarmDefs.fanFault.limit,
      roomTempHigh:   this.roomTemp > this.alarmDefs.roomTempHigh.limit,
      roomTempLow:    this.roomTemp < this.alarmDefs.roomTempLow.limit,
    }

    Object.entries(checks).forEach(([key, triggered]) => {
      const was = this.alarmState[key]
      if (triggered && !was) {
        this.alarmState[key] = true
        this.alarmHistory.unshift({
          key, msg: this.alarmDefs[key].msg,
          time: new Date().toISOString(), type: 'alarm'
        })
      } else if (!triggered && was) {
        this.alarmState[key] = false
        this.alarmHistory.unshift({
          key, msg: this.alarmDefs[key].msg + ' 해제',
          time: new Date().toISOString(), type: 'clear'
        })
      }
    })
    if (this.alarmHistory.length > 50) this.alarmHistory = this.alarmHistory.slice(0, 50)
  }

  setScenario(scenario) {
    this.scenario = scenario
    this.scenarioTimer = 0
    if (scenario === 'normal') {
      this.runStatus = true
      // 값을 정상 범위로 서서히 복귀 (normal tick에서 처리)
    }
  }

  // 실내 목표온도 설정 (16~30°C)
  setRoomSP(value) {
    const v = Number(value)
    if (!isNaN(v)) this.roomSP = Math.min(30, Math.max(16, v))
  }

  // 외기 온도 설정 (-15 ~ 45°C)
  setOutdoorTemp(value) {
    const v = Number(value)
    if (!isNaN(v)) this.outdoorTemp = Math.min(45, Math.max(-15, v))
  }

  // 댐퍼 개도 설정 (0~1): { oa, ea }
  setDampers(d) {
    if (!d) return
    const f = (x, cur) => { const n = Number(x); return isNaN(n) ? cur : Math.min(1, Math.max(0, n)) }
    if (d.oa != null) this.oaDamper = f(d.oa, this.oaDamper)
    if (d.ra != null) this.raDamper = f(d.ra, this.raDamper)
    if (d.ea != null) this.eaDamper = f(d.ea, this.eaDamper)
  }

  // PID 게인 설정 (0~20). 게인 변경 시 적분항 리셋 (windup 방지)
  setPID(gains) {
    if (!gains) return
    const f = (x, d) => { const n = Number(x); return isNaN(n) ? d : Math.min(20, Math.max(0, n)) }
    this.pid = {
      kp: f(gains.kp, this.pid.kp),
      ki: f(gains.ki, this.pid.ki),
      kd: f(gains.kd, this.pid.kd),
    }
    this._pidIntegral = 0
  }

  getState() {
    const activeAlarms = Object.entries(this.alarmState)
      .filter(([, v]) => v)
      .map(([k]) => ({ key: k, msg: this.alarmDefs[k].msg }))

    return {
      id: this.id,
      name: this.name,
      runStatus: this.runStatus,
      scenario: this.scenario,
      roomTemp: +this.roomTemp.toFixed(1),
      roomSP: this.roomSP,
      pid: { ...this.pid },
      pidError: +(this.roomTemp - this.roomSP).toFixed(2),
      outdoorTemp: +this.outdoorTemp.toFixed(1),
      mixedTemp: +this.mixedTemp.toFixed(1),
      oaDamper: this.oaDamper,
      raDamper: this.raDamper,
      eaDamper: this.eaDamper,
      points: {
        roomTemp:       { value: +this.roomTemp.toFixed(1),      unit: '°C',  label: '실내 온도',   sp: this.roomSP,     alarmHigh: 28,  alarmLow: 18 },
        outdoorTemp:    { value: +this.outdoorTemp.toFixed(1),   unit: '°C',  label: '외기 온도' },
        mixedTemp:      { value: +this.mixedTemp.toFixed(1),     unit: '°C',  label: '혼합공기' },
        supplyTemp:     { value: +this.supplyTemp.toFixed(1),     unit: '°C',  label: '급기 온도',                       alarmHigh: 20,  alarmLow: 15 },
        returnTemp:     { value: +this.returnTemp.toFixed(1),     unit: '°C',  label: '환기 온도' },
        supplyHumidity: { value: +this.supplyHumidity.toFixed(1), unit: '%RH', label: '급기 습도',   sp: this.humiditySP, alarmHigh: 62,  alarmLow: 38 },
        filterDP:       { value: +this.filterDP.toFixed(1),       unit: 'Pa',  label: '필터 차압',                        alarmHigh: 150 },
        fanSpeed:       { value: Math.round(this.fanSpeed),        unit: 'RPM', label: '팬 속도',                          alarmLow: 500 },
        coolValve:      { value: +this.coolValve.toFixed(1),      unit: '%',   label: '냉각 밸브' },
        heatValve:      { value: +this.heatValve.toFixed(1),      unit: '%',   label: '가열 밸브' },
        airflow:        { value: Math.round(this.airflow),         unit: 'CMH', label: '풍량' },
      },
      alarms: activeAlarms,
      alarmHistory: this.alarmHistory.slice(0, 20),
    }
  }
}

module.exports = AHU
