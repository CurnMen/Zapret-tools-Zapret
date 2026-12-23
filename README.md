# Zapret — аддон для Zapret Tools

Аддон «Zapret» для Zapret Tools: управление сборками Zapret, списки доменов, служба, сеть, hosts, blockcheck и диагностика.

Репозиторий открытый. Пакет ставится в хаб Zapret Tools через менеджер аддонов
(кнопка «Установить аддон») или командой `zapret-tools.exe addon-install <zip>`.

## Сборка пакета

```bash
cargo test --workspace --lib
python scripts/package-addons.py
```

Готовый zip появится в `dist/addons/zapret-addon-<версия>.zip`.
При установке платного аддона без активной лицензии хаб ставит его выключенным.
