# Zapret — аддон для Zapret Tools

Аддон «Zapret» для Zapret Tools: управление сборками Zapret, списки доменов, служба, сеть, hosts, blockcheck и диагностика.

Репозиторий открытый. Пакет ставится в хаб Zapret Tools через менеджер аддонов
(кнопка «Установить аддон») или командой `zapret-tools.exe addon-install <zip>`.

## Скачать

Готовый пакет лежит в разделе [Releases](../../releases/latest) (`zapret-addon-1.0.0.zip`). Скачайте zip и в хабе Zapret Tools нажмите
«Установить аддон».

## Сборка пакета

```bash
cargo test --workspace --lib
python scripts/package-addons.py
```

Готовый zip появится в `dist/addons/zapret-addon-<версия>.zip`.
Выпуск релиза: поставьте тег версии и запушьте его (`git tag v1.0.0 && git push origin v1.0.0`).
Workflow `.github/workflows/release.yml` прогонит тесты, соберёт zip и опубликует релиз.
