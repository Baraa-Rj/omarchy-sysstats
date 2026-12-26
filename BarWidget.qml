import QtQuick
import Quickshell.Io
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "Model.js" as Model

BarWidget {
  id: root
  moduleName: "baraa.sysstats"
  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight

  // How often the bar samples, and the share of CPU or memory that turns the
  // widget the urgent color.
  property int sampleInterval: 2000
  property int alertPercent: 90

  property bool popupOpen: false

  // Latest readings; -1 means not read yet (or not available here).
  property var cpuSample: null
  property real cpuUsage: -1
  property var memory: null
  readonly property real memoryUsage: memory ? Model.percentOf(memory.used, memory.total) : -1
  property var cpuHistory: []
  property var memoryHistory: []
  property var load: []
  property int uptime: -1
  property real temperature: -1
  property string temperaturePath: ""
  property var topProcesses: []
  property int cores: 1

  readonly property bool alerting: cpuUsage >= alertPercent || memoryUsage >= alertPercent

  function close() { popupOpen = false }

  function percent(value) {
    return value < 0 ? "–" : strings.t("percent").arg(Commons.I18n.formatNumber(Math.round(value)))
  }

  function gib(kib) {
    return Commons.I18n.formatNumber(Model.kibToGib(kib), 1)
  }

  function sample() {
    statFile.reload()
    meminfoFile.reload()
    if (root.popupOpen) {
      loadFile.reload()
      uptimeFile.reload()
      if (root.temperaturePath !== "") temperatureFile.reload()
    }
  }

  function openMonitor() {
    root.popupOpen = false
    if (root.bar) root.bar.run("omarchy-launch-or-focus-tui btop")
  }

  onPopupOpenChanged: if (popupOpen) { sample(); topProc.running = true }

  Translations { id: strings; directory: Qt.resolvedUrl("i18n") }

  FileView {
    id: statFile
    path: "/proc/stat"
    blockLoading: true
    printErrors: false
    onLoaded: {
      var current = Model.parseCpu(text())
      var usage = Model.cpuPercent(root.cpuSample, current)
      root.cpuSample = current
      if (usage < 0) return
      root.cpuUsage = usage
      root.cpuHistory = Model.pushHistory(root.cpuHistory, usage)
    }
  }

  FileView {
    id: meminfoFile
    path: "/proc/meminfo"
    blockLoading: true
    printErrors: false
    onLoaded: {
      root.memory = Model.parseMemory(text())
      if (root.memory) root.memoryHistory = Model.pushHistory(root.memoryHistory, root.memoryUsage)
    }
  }

  FileView {
    id: loadFile
    path: "/proc/loadavg"
    blockLoading: true
    printErrors: false
    onLoaded: root.load = Model.parseLoad(text())
  }

  FileView {
    id: uptimeFile
    path: "/proc/uptime"
    blockLoading: true
    printErrors: false
    onLoaded: root.uptime = Model.parseUptime(text())
  }

  FileView {
    id: temperatureFile
    path: root.temperaturePath
    blockLoading: true
    printErrors: false
    onLoaded: root.temperature = Model.parseTemperature(text())
    onLoadFailed: root.temperature = -1
  }

  // Finds the CPU temperature sensor once; hwmon numbers change between boots.
  Process {
    id: sensorProc
    running: true
    command: ["sh", "-c", "for d in /sys/class/hwmon/hwmon*; do [ -r \"$d/temp1_input\" ] && printf '%s %s\\n' \"$(cat \"$d/name\" 2>/dev/null)\" \"$d/temp1_input\"; done; true"]
    stdout: StdioCollector {
      onStreamFinished: root.temperaturePath = Model.pickTemperatureSensor(text)
    }
  }

  Process {
    id: coresProc
    running: true
    command: ["nproc"]
    stdout: StdioCollector {
      onStreamFinished: {
        var n = parseInt(text, 10)
        root.cores = n > 0 && n <= 4096 ? n : 1
      }
    }
  }

  // The busiest processes, read only while the card is open. Two frames half a
  // second apart, because the first one averages over each process's life.
  Process {
    id: topProc
    command: ["env", "LC_ALL=C", "top", "-b", "-n", "2", "-d", "0.5", "-o", "%CPU", "-w", "512"]
    stdout: StdioCollector {
      onStreamFinished: root.topProcesses = Model.parseTop(text, root.cores, 5)
    }
  }

  Timer {
    interval: root.sampleInterval
    running: true
    repeat: true
    triggeredOnStart: true
    onTriggered: {
      root.sample()
      if (root.popupOpen && !topProc.running) topProc.running = true
    }
  }

  WidgetButton {
    id: button
    anchors.fill: parent
    bar: root.bar
    active: root.alerting
    text: "\u{F0EE0} " + root.percent(root.cpuUsage) + "  \u{F035B} " + root.percent(root.memoryUsage)
    tooltipText: strings.t("tooltip")
    onPressed: function(mouseButton) {
      if (mouseButton === Qt.RightButton) root.openMonitor()
      else root.popupOpen = !root.popupOpen
    }
  }

  component Label: Text {
    textFormat: Text.PlainText
    color: Commons.Color.popups.text
    font.family: Style.font.family
    font.pixelSize: Style.font.body
  }

  // A label on the start side and its value on the end side.
  component StatRow: Item {
    property string label: ""
    property string value: ""
    property bool strong: false
    width: parent ? parent.width : 0
    implicitHeight: Math.max(labelText.implicitHeight, valueText.implicitHeight)

    Label {
      id: labelText
      anchors.left: parent.left
      anchors.right: valueText.left
      anchors.rightMargin: Style.space(8)
      text: parent.label
      font.bold: parent.strong
      elide: Text.ElideRight
      opacity: parent.strong ? 1 : 0.7
    }
    Label {
      id: valueText
      anchors.right: parent.right
      text: parent.value
      font.bold: parent.strong
    }
  }

  // The last minute of samples as bars, newest at the end.
  component Sparkline: Row {
    id: spark
    property var values: []
    property color barColor: Commons.Color.accent
    width: parent ? parent.width : 0
    height: Style.space(28)
    spacing: Style.space(2)

    Repeater {
      model: Model.HISTORY_LENGTH
      delegate: Item {
        required property int index
        readonly property int offset: Model.HISTORY_LENGTH - spark.values.length
        readonly property real value: index >= offset ? spark.values[index - offset] : -1
        width: (spark.width - spark.spacing * (Model.HISTORY_LENGTH - 1)) / Model.HISTORY_LENGTH
        height: spark.height

        Rectangle {
          anchors.bottom: parent.bottom
          width: parent.width
          height: parent.value < 0 ? Style.space(1) : Math.max(Style.space(1), parent.height * parent.value / 100)
          radius: Style.space(1)
          color: spark.barColor
          opacity: parent.value < 0 ? 0.15 : (parent.index === Model.HISTORY_LENGTH - 1 ? 1 : 0.6)
        }
      }
    }
  }

  PopupCard {
    id: popup
    anchorItem: root
    bar: root.bar
    owner: root
    open: root.popupOpen
    contentWidth: popup.fittedContentWidth(Style.space(300))
    contentHeight: popup.fittedContentHeight(column.implicitHeight)

    Column {
      id: column
      width: parent.width
      spacing: Style.space(8)

      Label {
        text: strings.t("title")
        font.pixelSize: Style.font.subtitle
        font.bold: true
      }

      StatRow { label: strings.t("cpu"); value: root.percent(root.cpuUsage); strong: true }
      Sparkline {
        values: root.cpuHistory
        barColor: root.cpuUsage >= root.alertPercent ? Commons.Color.urgent : Commons.Color.accent
      }

      StatRow {
        label: strings.t("memory")
        value: root.memory ? strings.t("ofGib").arg(root.gib(root.memory.used)).arg(root.gib(root.memory.total)) : "–"
        strong: true
      }
      Sparkline {
        values: root.memoryHistory
        barColor: root.memoryUsage >= root.alertPercent ? Commons.Color.urgent : Commons.Color.accent
      }

      StatRow {
        visible: root.memory !== null && root.memory.swapTotal > 0
        label: strings.t("swap")
        value: root.memory ? strings.t("ofGib").arg(root.gib(root.memory.swapUsed)).arg(root.gib(root.memory.swapTotal)) : ""
      }
      StatRow {
        visible: root.temperature >= 0
        label: strings.t("temperature")
        value: strings.t("celsius").arg(Commons.I18n.formatNumber(Math.round(root.temperature)))
      }
      StatRow {
        visible: root.load.length === 3
        label: strings.t("load")
        value: root.load.map(function(v) { return Commons.I18n.formatNumber(v, 2) }).join("  ")
      }
      StatRow {
        visible: root.uptime >= 0
        label: strings.t("uptime")
        value: {
          var d = Model.splitDuration(root.uptime)
          var f = Commons.I18n.formatNumber
          return d.days > 0
            ? strings.t("durationDays").arg(f(d.days)).arg(f(d.hours)).arg(f(d.minutes))
            : strings.t("durationHours").arg(f(d.hours)).arg(f(d.minutes))
        }
      }

      Item { width: 1; height: Style.space(2) }

      StatRow { label: strings.t("topProcesses"); value: strings.t("cpu"); strong: true }

      Label {
        visible: root.topProcesses.length === 0
        text: strings.t("reading")
        opacity: 0.6
      }

      Repeater {
        model: root.topProcesses
        delegate: StatRow {
          required property var modelData
          label: modelData.name
          value: root.percent(modelData.cpu)
        }
      }

      Button {
        text: strings.t("openMonitor")
        bordered: true
        onClicked: root.openMonitor()
      }
    }
  }
}
