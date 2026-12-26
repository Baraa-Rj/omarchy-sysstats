// Run with: node --test ~/.config/omarchy/plugins/baraa.sysstats/tests/
const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const vm = require("node:vm")

// Model.js is a QML library: drop the pragma and evaluate it as a script.
const source = fs.readFileSync(path.join(__dirname, "..", "Model.js"), "utf8").replace(/^\.pragma library\s*$/m, "")
const Model = {}
vm.runInNewContext(source, Model)

test("cpu usage comes from the difference between two samples", () => {
  const a = Model.parseCpu("cpu  100 0 100 700 100 0 0 0 0 0\ncpu0 1 2 3 4\n")
  const b = Model.parseCpu("cpu  150 0 150 750 150 0 0 0 0 0\n")
  assert.deepEqual({ ...a }, { idle: 800, total: 1000 })
  assert.equal(Model.cpuPercent(a, b), 50)
  assert.equal(Model.cpuPercent(null, b), -1)
  assert.equal(Model.cpuPercent(b, b), -1)
  assert.equal(Model.parseCpu("garbage"), null)
})

test("memory uses MemAvailable, and swap is optional", () => {
  const m = Model.parseMemory("MemTotal: 16000000 kB\nMemFree: 1000 kB\nMemAvailable: 4000000 kB\nSwapTotal: 0 kB\nSwapFree: 0 kB\n")
  assert.equal(m.used, 12000000)
  assert.equal(Model.percentOf(m.used, m.total), 75)
  assert.equal(m.swapTotal, 0)
  assert.equal(Model.parseMemory("MemTotal: 0 kB"), null)
  assert.equal(Model.parseMemory(""), null)
})

test("load, uptime and temperature parse and reject nonsense", () => {
  assert.deepEqual([...Model.parseLoad("7.05 3.74 2.67 7/1544 504098\n")], [7.05, 3.74, 2.67])
  assert.deepEqual([...Model.parseLoad("x")], [])
  assert.equal(Model.parseUptime("93784.12 100.00\n"), 93784)
  assert.equal(Model.parseUptime(""), -1)
  assert.equal(Model.parseTemperature("54000\n"), 54)
  assert.equal(Model.parseTemperature("-5"), -1)
  assert.equal(Model.parseTemperature("9999999"), -1)
  const d = Model.splitDuration(93784)
  assert.deepEqual({ ...d }, { days: 1, hours: 2, minutes: 3 })
})

test("the CPU package sensor wins over other hwmon sensors", () => {
  const listing = [
    "nvme /sys/class/hwmon/hwmon2/temp1_input",
    "acpitz /sys/class/hwmon/hwmon7/temp1_input",
    "coretemp /sys/class/hwmon/hwmon4/temp1_input",
    "evil; rm -rf / /sys/class/hwmon/hwmon9/temp1_input",
    "coretemp /etc/passwd"
  ].join("\n")
  assert.equal(Model.pickTemperatureSensor(listing), "/sys/class/hwmon/hwmon4/temp1_input")
  assert.equal(Model.pickTemperatureSensor("nvme /sys/class/hwmon/hwmon2/temp1_input"), "")
})

const TOP = `top - 10:00:00 up 1 day
    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND
      1 root      20   0   22000  12000   9000 S 900.0   0.1   0:01.00 lifetime-average
top - 10:00:01 up 1 day
    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND
 503718 baraa     20   0   17.9g 227540 101988 S 126.2   2.9   0:11.80 pwsh
   4157 baraa     20   0 1450.2g  92508  35764 S  16.0   1.2   8:12.63 Web Content
     42 baraa     20   0    1000   1000   1000 S   8.0   0.1   0:00.01 <img src="https://example.invalid/t">
     43 baraa     20   0    1000   1000   1000 S   4.0   0.1   0:00.01 bad\u0007\u001b[31mname
`

test("top: second frame only, per-machine CPU share, bounded and cleaned names", () => {
  const procs = Model.parseTop(TOP, 8, 5)
  assert.equal(procs.length, 4)
  assert.equal(procs[0].name, "pwsh")
  assert.equal(procs[0].cpu, 126.2 / 8)
  assert.equal(procs[1].name, "Web Content")
  // Markup is kept as literal text (the QML shows it with Text.PlainText),
  // but length is bounded.
  assert.ok(procs[2].name.startsWith("<img"))
  assert.ok(procs[2].name.length <= Model.MAX_NAME_LENGTH)
  assert.equal(procs[3].name, "bad[31mname")
  assert.equal(Model.parseTop(TOP, 8, 2).length, 2)
  assert.deepEqual([...Model.parseTop("", 8, 5)], [])
})

test("history keeps the most recent samples", () => {
  let h = []
  for (let i = 0; i < Model.HISTORY_LENGTH + 5; i++) h = Model.pushHistory(h, i)
  assert.equal(h.length, Model.HISTORY_LENGTH)
  assert.equal(h[h.length - 1], Model.HISTORY_LENGTH + 4)
})
