# System Stats for the Omarchy bar

**CPU and memory use in the bar, turning the urgent color at 90%.**

![Omarchy bar widget](https://img.shields.io/badge/Omarchy-bar%20widget-1f6feb)
![Languages: English and Arabic](https://img.shields.io/badge/languages-English%20%7C%20Arabic-6f42c1)
[![License: MIT](https://img.shields.io/badge/license-MIT-2ea44f)](LICENSE)

- **Left click** opens a card with the last minute of CPU and memory, swap, temperature, load, uptime and the busiest processes
- **Right click** opens btop

## Install

```bash
omarchy plugin add https://github.com/Baraa-Rj/omarchy-sysstats.git --enable
```

It needs a version of [Omarchy](https://omarchy.org) with plugin support (4 or newer). To remove it: `omarchy plugin remove baraa.sysstats`.

## Requirements

`top` (procps), and `btop` for the right click. Both come with Omarchy.

English and Arabic are included; the widget follows Omarchy's language.

## Tests

```bash
node --test
```

## More for the Omarchy bar

- [Claude Usage](https://github.com/Baraa-Rj/omarchy-claudeusage): what you used Claude Code for, and the tokens it took
- [Job Tracker](https://github.com/Baraa-Rj/omarchy-jobtracker): count your job applications with one click
- [BongoCat](https://github.com/Baraa-Rj/omarchy-bongocat): your BongoCat's state, mood and pomodoro

## License

[MIT](LICENSE)
