# System Stats for the Omarchy bar

CPU and memory use in the bar, turning the urgent color at 90%.

- **Left click** opens a card with the last minute of CPU and memory, swap, temperature, load, uptime and the busiest processes
- **Right click** opens btop

## Install

```bash
omarchy plugin add https://github.com/Baraa-Rj/omarchy-sysstats.git --enable
```

## Requirements

`top` (procps), and `btop` for the right click. Both come with Omarchy.

English and Arabic are included; the widget follows Omarchy's language.

## Tests

```bash
node --test tests/
```

## License

[MIT](LICENSE)
