.pragma library

// Pure parsing and formatting for the System Stats widget. Everything here
// takes text read from /proc, /sys or `top` and returns plain values, so it
// can be tested outside the shell (see tests/model.test.js).

var MAX_NAME_LENGTH = 32
var HISTORY_LENGTH = 30

// /proc/stat's aggregate "cpu" line → { idle, total } jiffies, or null.
function parseCpu(text) {
  var line = String(text || "").split("\n")[0] || ""
  var match = line.match(/^cpu\s+(.*)$/)
  if (!match) return null
  var fields = match[1].trim().split(/\s+/).map(Number)
  if (fields.length < 4 || fields.some(isNaN)) return null
  // user nice system idle iowait irq softirq steal [guest guest_nice]
  // guest time is already counted in user and nice, so leave it out.
  var counted = fields.slice(0, 8)
  var total = counted.reduce(function(sum, v) { return sum + v }, 0)
  var idle = fields[3] + (fields[4] || 0)
  return { idle: idle, total: total }
}

// Busy share of the CPU between two parseCpu samples, 0–100, or -1.
function cpuPercent(previous, current) {
  if (!previous || !current) return -1
  var total = current.total - previous.total
  var idle = current.idle - previous.idle
  if (total <= 0) return -1
  return clamp(100 * (total - idle) / total, 0, 100)
}

// /proc/meminfo → { total, available, used, swapTotal, swapUsed } in KiB.
function parseMemory(text) {
  var fields = {}
  var rows = String(text || "").split("\n")
  for (var i = 0; i < rows.length; i++) {
    var match = rows[i].match(/^(\w+):\s+(\d+)/)
    if (match) fields[match[1]] = Number(match[2])
  }
  if (!(fields.MemTotal > 0) || fields.MemAvailable === undefined) return null
  var swapTotal = fields.SwapTotal || 0
  return {
    total: fields.MemTotal,
    available: fields.MemAvailable,
    used: Math.max(0, fields.MemTotal - fields.MemAvailable),
    swapTotal: swapTotal,
    swapUsed: Math.max(0, swapTotal - (fields.SwapFree || 0))
  }
}

function percentOf(part, whole) {
  return whole > 0 ? clamp(100 * part / whole, 0, 100) : 0
}

// /proc/loadavg → [1 min, 5 min, 15 min], or [].
function parseLoad(text) {
  var parts = String(text || "").trim().split(/\s+/).slice(0, 3).map(Number)
  return parts.length === 3 && !parts.some(isNaN) ? parts : []
}

// /proc/uptime → whole seconds, or -1.
function parseUptime(text) {
  var first = String(text || "").trim().split(/\s+/)[0]
  var seconds = first === "" ? NaN : Number(first)
  return isNaN(seconds) || seconds < 0 ? -1 : Math.floor(seconds)
}

// /sys/…/temp*_input (millidegrees) → °C, or -1.
function parseTemperature(text) {
  var milli = Number(String(text || "").trim())
  if (isNaN(milli) || milli <= 0 || milli > 150000) return -1
  return milli / 1000
}

// Lines of "<hwmon name> <temp input path>" → the CPU package sensor's path,
// preferring the drivers that report the package itself, or "".
var SENSOR_PRIORITY = ["coretemp", "k10temp", "zenpower", "cpu_thermal", "acpitz"]

function pickTemperatureSensor(text) {
  var best = ""
  var bestRank = SENSOR_PRIORITY.length
  var rows = String(text || "").split("\n")
  for (var i = 0; i < rows.length; i++) {
    var match = rows[i].match(/^(\S+) (\/sys\/class\/hwmon\/hwmon\d+\/temp\d+_input)$/)
    if (!match) continue
    var rank = SENSOR_PRIORITY.indexOf(match[1])
    if (rank !== -1 && rank < bestRank) {
      best = match[2]
      bestRank = rank
    }
  }
  return best
}

// Batch `top` output with two frames → the busiest processes of the second
// frame (the first one averages over each process's whole life). %CPU is
// divided by the core count so it reads as a share of the whole machine.
function parseTop(text, cores, limit) {
  var rows = String(text || "").split("\n")
  var headers = 0
  var result = []
  cores = cores > 0 ? cores : 1
  limit = limit > 0 ? limit : 5
  for (var i = 0; i < rows.length && result.length < limit; i++) {
    var row = rows[i].trim()
    if (/^PID\s/.test(row)) { headers++; continue }
    if (headers < 2 || row === "") continue
    var cols = row.split(/\s+/)
    if (cols.length < 12) continue
    var pid = Number(cols[0])
    var cpu = Number(cols[8])
    var mem = Number(cols[9])
    if (!(pid > 0) || isNaN(cpu) || isNaN(mem)) continue
    result.push({
      pid: pid,
      name: cleanName(cols.slice(11).join(" ")),
      cpu: clamp(cpu / cores, 0, 100),
      mem: clamp(mem, 0, 100)
    })
  }
  return result
}

// Process names come from other programs: keep them short and printable.
function cleanName(name) {
  var cleaned = String(name || "").replace(/[\u0000-\u001f\u007f-\u009f]/g, "").trim()
  if (cleaned.length > MAX_NAME_LENGTH) cleaned = cleaned.slice(0, MAX_NAME_LENGTH - 1) + "…"
  return cleaned || "?"
}

// Appends a sample and keeps the most recent HISTORY_LENGTH of them.
function pushHistory(history, value) {
  var next = (history || []).concat([value])
  return next.length > HISTORY_LENGTH ? next.slice(next.length - HISTORY_LENGTH) : next
}

function kibToGib(kib) {
  return kib / (1024 * 1024)
}

// Seconds → { days, hours, minutes }.
function splitDuration(seconds) {
  seconds = Math.max(0, Math.floor(seconds))
  return {
    days: Math.floor(seconds / 86400),
    hours: Math.floor(seconds % 86400 / 3600),
    minutes: Math.floor(seconds % 3600 / 60)
  }
}

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value))
}
