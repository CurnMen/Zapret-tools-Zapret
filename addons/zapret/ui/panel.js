// Интерфейс аддона «Zapret».
// Скрипт выполняется в окне хаба и вызывает команды своего бэкенда через ZapretHub.
(function () {
  'use strict';
  const Hub = window.ZapretHub;
  const { $id, escapeHtml, logTo, showToast, showConfirm } = Hub;
  const invoke = (cmd, args) => Hub.invoke('zapret', cmd, args);
  const { open } = window.__TAURI__.dialog;


  // Второстепенные настройки службы (фильтры, порты, YouTube WS, обновления)
  // свёрнуты, чтобы редактор списков получал больше места. Краткое состояние
  // остаётся видно в строке-сводке.
  const EXTRA_SETTINGS_KEY = 'zapretTools.serviceSettingsOpen';
  function setExtraSettingsOpen(open) {
    const panel = $id('extraSettings');
    const toggle = $id('extraSettingsToggle');
    if (!panel || !toggle) return;
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    try { localStorage.setItem(EXTRA_SETTINGS_KEY, open ? '1' : '0'); } catch {}
  }
  function updateServiceSettingsSummary() {
    const summary = $id('extraSettingsSummary');
    if (!summary) return;
    const parts = [];
    const game = $id('toggleGame');
    if (game) parts.push('Game Filter ' + (game.checked ? 'вкл' : 'выкл'));
    const ipset = $id('ipsetState');
    if (ipset && ipset.value) parts.push('IPSet ' + (typeof IPSET_LABELS !== 'undefined' && IPSET_LABELS[ipset.value] || ipset.value));
    const ws = $id('youtubeWsMode');
    if (ws && ws.value) parts.push('YouTube WS ' + ws.value);
    summary.textContent = parts.join(' · ');
  }
  $id('extraSettingsToggle').onclick = () => setExtraSettingsOpen($id('extraSettings').hidden);
  (function initExtraSettings() {
    let open = false;
    try { open = localStorage.getItem(EXTRA_SETTINGS_KEY) === '1'; } catch {}
    setExtraSettingsOpen(open);
  })();

  let state = { rootPath: null, activeVersion: null, versions: [], currentListFile: null, runningWinwsPath: null, trashFiles: [], hostsEntries: [], tools: [], toolProcesses: [] };

  const vpnPauseToggle = $id('toggleVpnPause');
  if (vpnPauseToggle) {
    vpnPauseToggle.onchange = async () => {
      await persistConfig();
      showToast(vpnPauseToggle.checked ? 'Пауза Zapret при VPN включена.' : 'Пауза Zapret при VPN выключена.', 'info');
    };
  }

  // События от бэкенда: пауза/возобновление Zapret из-за VPN.
  try {
    Hub.on('zapret', 'vpn-paused', () => {
      const el = $id('runningStatus');
      if (el) el.innerHTML = '<span class="status-dot"></span>ядро zapret на паузе (VPN)';
      showToast('Zapret поставлен на паузу из-за VPN.', 'info');
    });
    Hub.on('zapret', 'vpn-resumed', () => {
      const el = $id('runningStatus');
      if (el) el.innerHTML = '<span class="status-dot on"></span>ядро zapret запущено';
      showToast('Zapret возобновлён.', 'success');
    });
  } catch (e) {}

  // Zapret хранит в своём config.json только корень и активную версию.
  async function persistConfig() {
    try {
      await invoke('save_config', { config: {
        root_path: state.rootPath,
        active_version: state.activeVersion ? state.activeVersion.name : null,
        pause_on_vpn: ($id('toggleVpnPause') ? $id('toggleVpnPause').checked : true)
      } });
    } catch (e) {
      showToast('Не удалось сохранить настройки: ' + e, 'error');
    }
  }


  (async function init() {
    const config = await invoke('get_config');
    if (!config.root_path) return;

        state.rootPath = config.root_path;
    if ($id('toggleVpnPause')) $id('toggleVpnPause').checked = config.pause_on_vpn !== false;
    $id('rootStatus').textContent = state.rootPath;
    $id('rootBar').classList.add('connected');
    $id('quickActions').style.display = 'flex';
    $id('connectRootLabel').textContent = 'Сменить папку';
    $id('filterBar').style.display = 'flex';

    // Окно уже отрисовано: тяжёлые операции (скан версий, поиск winws.exe)
    // выполняем в фоне, не блокируя интерфейс.
    scanVersions(config.active_version).then(async () => {
      state.runningWinwsPath = await invoke('find_running_winws');
      if (state.runningWinwsPath && /\\bin\\winws2?\.exe$/i.test(state.runningWinwsPath)) {
        let rootDir = state.runningWinwsPath.substring(0, state.runningWinwsPath.lastIndexOf('\\'));
        rootDir = rootDir.substring(0, rootDir.lastIndexOf('\\'));
        const runningVersion = state.versions.find(v => v.path.toLowerCase() === rootDir.toLowerCase());
        if (runningVersion) {
          // Запущена другая версия: пересканируем её, чтобы списки, фильтры
          // и подсветка карточки соответствовали именно ей.
          await scanVersions(runningVersion.name);
          $id('activeVersionText').textContent = state.activeVersion.name + ' · запущена';
        }
      }

      if (state.runningWinwsPath) {
        $id('runningStatus').innerHTML = '<span class="status-dot on"></span>ядро zapret запущено';
      } else {
        $id('runningStatus').innerHTML = '<span class="status-dot"></span>ядро zapret не запущено';
      }

      scheduleZapretUpdateCheck();
    }).catch(e => showToast('Ошибка инициализации: ' + e, 'error'));
  })();


  $id('connectRootBtn').onclick = async () => {
    const selected = await open({ directory: true, multiple: false, title: 'Выберите папку Zapret' });
    if (selected) {
      state.rootPath = selected;
      // Другой корень: прежняя активная версия к нему не относится, иначе
      // списки и служба работали бы с папкой из старого корня.
      state.activeVersion = null;
      $id('rootStatus').textContent = selected;
      $id('rootBar').classList.add('connected');
      $id('quickActions').style.display = 'flex';
      $id('connectRootLabel').textContent = 'Сменить папку';
      $id('filterBar').style.display = 'flex';
      try {
        await scanVersions(null);
      } catch (e) {
        showToast('Не удалось прочитать папку Zapret: ' + e, 'error');
      }
    }
  };

  $id('connectRootBtn').addEventListener('contextmenu', async (e) => {
    e.preventDefault();
    if (await showConfirm('Добавить ярлык Zapret Tools в меню Пуск?')) {
      try {
        await invoke('create_start_menu_shortcut');
        showToast('Ярлык создан. Ищите в меню Пуск.', 'success');
      } catch (e) {
        showToast('Не удалось создать ярлык: ' + e, 'error');
      }
    }
  });

  async function scanVersions(preferredActive) {
    if (!state.rootPath) return;
    state.versions = await invoke('scan_versions', { basePath: state.rootPath });
    if (preferredActive) state.activeVersion = state.versions.find(v => v.name === preferredActive) || state.versions[0];
    else if (!state.activeVersion && state.versions.length > 0) state.activeVersion = state.versions[0];

    if (state.activeVersion) {
      $id('activeVersionBadge').style.display = '';
      $id('activeVersionText').textContent = state.activeVersion.name;
      $id('listsContent').style.display = 'flex';
      await persistConfig();

      await syncGameFilterUi();
      await syncYoutubeWsMode();
      await syncIpsetState();
      await syncZapretUpdates();
      // Папка могла быть выбрана уже после старта: без этого проверка
      // обновлений Zapret для неё так и не запускалась.
      scheduleZapretUpdateCheck();

      const select = $id('strategySelect');
      select.innerHTML = '<option value="">Стратегия не выбрана</option>';
      const strategies = await invoke('list_strategies', { versionPath: state.activeVersion.path });
      strategies.forEach(s => { const opt = document.createElement('option'); opt.value = s; opt.textContent = s; select.appendChild(opt); });

      loadListsTab();
    } else {
      // В выбранной папке нет версий Zapret: не оставляем старую подпись.
      $id('activeVersionBadge').style.display = 'none';
      $id('activeVersionText').textContent = 'Версия не выбрана';
      $id('listsContent').style.display = 'none';
      await persistConfig();
    }
    renderVersions();
  }

  async function checkRunning() {
    state.runningWinwsPath = await invoke('find_running_winws');
    if (state.runningWinwsPath) {
      $id('runningStatus').innerHTML = '<span class="status-dot on"></span>ядро zapret запущено';
      if (state.activeVersion && state.runningWinwsPath.toLowerCase().includes(state.activeVersion.name.toLowerCase())) {
        $id('activeVersionText').textContent = state.activeVersion.name + ' · запущена';
      }
    } else {
      $id('runningStatus').innerHTML = '<span class="status-dot"></span>ядро zapret не запущено';
      if (state.activeVersion) $id('activeVersionText').textContent = state.activeVersion.name;
    }
  }

  $id('btnOpenRoot').onclick = () => {
    if (!state.rootPath) return;
    invoke('open_folder', { path: state.rootPath }).catch((e) => showToast(String(e), 'error'));
  };
  $id('btnOpenRunning').onclick = () => {
      if (state.runningWinwsPath && /\\bin\\winws2?\.exe$/i.test(state.runningWinwsPath)) {
      let dir = state.runningWinwsPath.replace(/[\\/][^\\/]+$/, '');
      if (/[\\/]bin$/i.test(dir)) dir = dir.replace(/[\\/]bin$/i, '');
      invoke('open_folder', { path: dir }).catch((e) => showToast(String(e), 'error'));
    } else showToast('Не удалось определить путь к запущенной версии.', 'error');
  };

  ['btnSrvStart', 'btnSrvStop', 'btnSrvRemove'].forEach((id, i) => {
    const btn = $id(id);
    if (!btn) return;
    const actions = ['start', 'stop', 'remove'];
    btn.onclick = async () => {
      if (!state.activeVersion) return showToast('Выберите версию.', 'info');
      if (i === 2 && !(await showConfirm('Удалить службу zapret?'))) return;
      try {
        await invoke('manage_service', { versionPath: state.activeVersion.path, action: actions[i] });
        logTo($id('versionsLog'), `Команда [${actions[i]}] отправлена`, 'ok');
        setTimeout(checkRunning, 2000);
      } catch(e) { showToast(String(e), 'error'); }
    };
  });

  $id('btnSrvInstall').onclick = async () => {
    const strat = $id('strategySelect').value;
    if (!strat) return showToast('Сначала выберите стратегию из списка.', 'info');
    try {
      await invoke('install_strategy', { versionPath: state.activeVersion.path, strategyName: strat });
      logTo($id('versionsLog'), `Установка стратегии ${strat}`, 'ok');
      setTimeout(checkRunning, 3000);
    } catch(e) { showToast('Ошибка установки стратегии: ' + e, 'error'); }
  };

  // ---- Game Filter: порты service.bat -------------------------------------
  const GAME_FILTER_DEFAULT_PORTS = '1024-65535';

  // service.bat читает `mode=all|tcp|udp`, `tcp=...`, `udp=...` без проверок,
  // поэтому мусор отсекаем здесь: иначе служба просто не запустится.
  const PORT_TOKEN = /^(\d{1,5})(?:-(\d{1,5}))?$/;

  function isValidPortRange(value) {
    if (!value) return false;
    return value.split(',').every(part => {
      const match = part.trim().match(PORT_TOKEN);
      if (!match) return false;
      const start = Number(match[1]);
      const end = match[2] ? Number(match[2]) : start;
      return start >= 1 && end <= 65535 && start <= end;
    });
  }

  function portFieldVisible(input) {
    const field = input.closest('.port-field');
    return !field || !field.hidden;
  }

  // Game Filter и YouTube WS попадают в аргументы службы при её создании:
  // в 2.0.0 они зашиты в ImagePath, поэтому перезапуск ничего не меняет.
  // Предлагаем переустановку кнопкой прямо в тосте.
  function offerServiceReinstall(message) {
    showToast(message, 'success', {
      actionLabel: 'Переустановить',
      timeout: 12000,
      onAction: () => reinstallService(),
    });
  }

  function updateGameFilterMode() {
    const mode = $id('gameFilterMode').value;
    $id('gameFilterTcpField').hidden = mode === 'udp';
    $id('gameFilterUdpField').hidden = mode === 'tcp';
  }

  function setGameFilterPortsVisible(enabled) {
    $id('gameFilterPorts').classList.toggle('is-open', Boolean(enabled));
  }

  function markGameFilterPortsValidity() {
    let ok = true;
    ['gameFilterTcp', 'gameFilterUdp'].forEach(id => {
      const input = $id(id);
      // Скрытое поле не проверяем: его значение всё равно уйдёт в файл
      // как есть, а видимое пользователь может исправить.
      const valid = !portFieldVisible(input) || isValidPortRange(input.value.trim());
      input.classList.toggle('is-invalid', !valid);
      if (!valid) ok = false;
    });
    return ok;
  }

  function gameFilterPayload() {
    const tcpInput = $id('gameFilterTcp');
    const udpInput = $id('gameFilterUdp');
    const valueOf = input => {
      const value = input.value.trim();
      // Скрытое поле: оставляем валидное значение, иначе — дефолт.
      if (!isValidPortRange(value)) return GAME_FILTER_DEFAULT_PORTS;
      return value;
    };
    return {
      versionPath: state.activeVersion.path,
      enabled: $id('toggleGame').checked,
      mode: $id('gameFilterMode').value,
      tcpRange: valueOf(tcpInput),
      udpRange: valueOf(udpInput),
    };
  }

  async function saveGameFilterConfig(toastMessage) {
    if (!state.activeVersion) return false;
    // Выключение должно срабатывать всегда, даже если в полях остался мусор:
    // файл просто удаляется, а порты в него не попадают.
    if ($id('toggleGame').checked && !markGameFilterPortsValidity()) {
      showToast('Порты: число 1–65535 или диапазон, например 1024-65535.', 'error');
      return false;
    }
    try {
      await invoke('toggle_game_filter', gameFilterPayload());
      if (toastMessage) offerServiceReinstall(toastMessage);
      return true;
    } catch (e) {
      showToast('Не удалось сохранить Game Filter: ' + e, 'error');
      return false;
    }
  }

  async function syncGameFilterUi() {
    if (!state.activeVersion) {
      setGameFilterPortsVisible(false);
      return;
    }
    // Rust отдаёт кортеж: (включён, режим, tcp, udp).
    const [enabled, mode, tcp, udp] = await invoke('get_game_filter_config', { versionPath: state.activeVersion.path });
    $id('toggleGame').checked = enabled;
    $id('gameFilterMode').value = ['all', 'tcp', 'udp'].includes(mode) ? mode : 'all';
    $id('gameFilterMode').dataset.previous = $id('gameFilterMode').value;
    $id('gameFilterTcp').value = tcp || GAME_FILTER_DEFAULT_PORTS;
    $id('gameFilterUdp').value = udp || GAME_FILTER_DEFAULT_PORTS;
    $id('gameFilterTcp').classList.remove('is-invalid');
    $id('gameFilterUdp').classList.remove('is-invalid');
    updateGameFilterMode();
    setGameFilterPortsVisible(enabled);
    updateServiceSettingsSummary();
  }

  $id('toggleGame').onchange = async (e) => {
    if (!state.activeVersion) return;
    const enabled = e.target.checked;
    setGameFilterPortsVisible(enabled);
    const saved = await saveGameFilterConfig();
    if (!saved) {
      // Файл не записался — возвращаем тумблер в прежнее положение.
      e.target.checked = !enabled;
      setGameFilterPortsVisible(!enabled);
      updateServiceSettingsSummary();
      return;
    }
    updateServiceSettingsSummary();
    offerServiceReinstall(
      'Game Filter ' + (enabled ? 'включён' : 'выключен') + '. Применится после переустановки службы.'
    );
  };

  $id('gameFilterMode').onchange = async (e) => {
    updateGameFilterMode();
    const saved = await saveGameFilterConfig('Режим Game Filter сохранён. Применится после переустановки службы.');
    if (saved) {
      e.target.dataset.previous = e.target.value;
    } else {
      // Файл не записался — возвращаем прежний режим, как у тумблера.
      e.target.value = e.target.dataset.previous || 'all';
      updateGameFilterMode();
    }
  };

  ['gameFilterTcp', 'gameFilterUdp'].forEach(id => {
    // change срабатывает по Enter и по уходу из поля — сохраняем сразу,
    // чтобы значения не терялись при закрытии окна.
    $id(id).addEventListener('change', () => {
      saveGameFilterConfig('Порты Game Filter сохранены. Применится после переустановки службы.');
    });
    $id(id).addEventListener('input', () => {
      $id(id).classList.toggle('is-invalid', !isValidPortRange($id(id).value.trim()));
    });
  });

  $id('gameFilterApply').onclick = async () => {
    if (!state.activeVersion) return;
    if (!$id('toggleGame').checked) {
      showToast('Сначала включите Game Filter.', 'info');
      return;
    }
    await saveGameFilterConfig('Настройки Game Filter сохранены. Применится после переустановки службы.');
  };

  // ---- YouTube WS: профиль googlevideo из service.bat 2.x ------------------
  async function syncYoutubeWsMode() {
    const select = $id('youtubeWsMode');
    if (!state.activeVersion) {
      select.disabled = true;
      return;
    }
    select.disabled = false;
    // Rust отвечает строкой режима; файла нет — вернётся ws-disorder.
    select.value = await invoke('get_youtube_ws_mode', { versionPath: state.activeVersion.path });
    updateServiceSettingsSummary();
  }

  $id('youtubeWsMode').onchange = async (e) => {
    if (!state.activeVersion) return;
    const mode = e.target.value;
    try {
      await invoke('set_youtube_ws_mode', { versionPath: state.activeVersion.path, mode });
      updateServiceSettingsSummary();
      offerServiceReinstall('YouTube WS: ' + mode + '. Применится после переустановки службы.');
    } catch (err) {
      showToast('Не удалось сохранить YouTube WS: ' + err, 'error');
      await syncYoutubeWsMode();
    }
  };

  // ---- IPSet: три состояния service.bat -----------------------------------
  const IPSET_LABELS = {
    loaded: 'загружен',
    none: 'выключен',
    any: 'все IP'
  };

  async function syncIpsetState() {
    const select = $id('ipsetState');
    if (!state.activeVersion) {
      select.value = 'none';
      select.dataset.previous = 'none';
      select.disabled = true;
      return;
    }
    select.disabled = false;
    // Rust отвечает строкой "loaded" | "none" | "any".
    const value = await invoke('get_ipset_state', { versionPath: state.activeVersion.path });
    const current = IPSET_LABELS[value] ? value : 'none';
    select.value = current;
    select.dataset.previous = current;
    updateServiceSettingsSummary();
  }

  $id('ipsetState').onchange = async (e) => {
    if (!state.activeVersion) return;
    const select = e.target;
    const previous = select.dataset.previous || 'none';
    const next = select.value;

    select.disabled = true;
    try {
      await invoke('set_ipset_state', { versionPath: state.activeVersion.path, state: next });
      select.dataset.previous = next;
      // Содержимое ipset-all.txt изменилось — перечитываем открытый файл.
      if (state.currentListFile) await selectListFile(state.currentListFile);
      showToast('IPSet: ' + IPSET_LABELS[next] + '. Перезапустите службу.', 'success');
    } catch (err) {
      select.value = previous;
      showToast('Не удалось изменить IPSet: ' + err, 'error');
    } finally {
      select.disabled = !state.activeVersion;
      updateServiceSettingsSummary();
    }
  };

  // ---- Обновления ---------------------------------------------------------
  async function syncZapretUpdates() {
    const toggle = $id('toggleZapretUpdates');
    if (!state.activeVersion) {
      toggle.checked = false;
      toggle.disabled = true;
      return;
    }
    toggle.disabled = false;
    toggle.checked = await invoke('get_zapret_update_check_status', { versionPath: state.activeVersion.path });
  }

  $id('toggleZapretUpdates').onchange = async (e) => {
    if (!state.activeVersion) return;
    const enabled = e.target.checked;
    try {
      await invoke('toggle_zapret_update_check', { versionPath: state.activeVersion.path, enabled });
      showToast('Проверка обновлений Zapret ' + (enabled ? 'включена' : 'выключена') + '.', 'success');
    } catch (err) {
      e.target.checked = !enabled;
      showToast('Не удалось изменить настройку: ' + err, 'error');
    }
  };


  async function loadListsTab() {
    if (!state.activeVersion) return;
    try {
      const files = await invoke('read_list_files', { versionPath: state.activeVersion.path });
      // После смены версии выбранный файл мог остаться от старой: его нет
      // в новом списке, а редактор и «Сохранить» работали бы с чужим именем.
      if (state.currentListFile && !files.some(f => f.name === state.currentListFile)) {
        state.currentListFile = null;
        listFileRequest += 1;
      }
      $id('fileList').innerHTML = files.map(f => {
        const isU = f.name.includes('-user');
        return `<button class="file-btn ${f.name === state.currentListFile ? 'active' : ''} ${isU ? 'user-file' : ''}" data-file="${escapeHtml(f.name)}">
        <span class="file-name">${escapeHtml(f.name)}</span>
        <span class="line-count">${f.lines === 999999 ? '...' : f.lines}</span>
      </button>`;
      }).join('');

      $id('fileList').querySelectorAll('.file-btn').forEach(btn => {
        btn.onclick = () => {
          $id('fileList').querySelectorAll('.file-btn').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          selectListFile(btn.dataset.file);
        };
      });

      if (!state.currentListFile) {
        $id('currentFileName').textContent = 'Файл не выбран';
        $id('fileContent').value = '';
        $id('fileContent').placeholder = 'Выберите файл в левой панели';
        $id('lineNumbers').innerHTML = '1';
        $id('fileStats').textContent = 'Строк: 0';
      }
    } catch (e) { logTo($id('fileLog'), 'Ошибка списка: ' + e, 'err'); }
  }

  let listFileRequest = 0;

  async function selectListFile(filename) {
    state.currentListFile = filename;
    $id('currentFileName').textContent = filename;
    $id('fileContent').placeholder = 'Содержимое файла';
    if ($id('fileLog')) $id('fileLog').innerHTML = '';

    $id('editorContainer').classList.remove('has-error');
    $id('errorIndicator').classList.remove('show');

    const spinner = $id('fileLoading');
    if (spinner) spinner.style.display = 'flex';
    const textarea = $id('fileContent');
    if (textarea) textarea.value = '';
    resetLineNumbersGutter();

    // Быстрый клик по другому файлу отменяет предыдущее чтение: иначе
    // медленный ответ старого файла перезапишет содержимое нового.
    const request = ++listFileRequest;
    const versionPath = state.activeVersion?.path;

    // 100 мс даём браузеру отрисовать спиннер до синхронной вставки большого текста.
    setTimeout(async () => {
      if (request !== listFileRequest) return;
      try {
        if (!versionPath) throw new Error('Версия не выбрана');
        const content = await invoke('read_list_file', { versionPath, fileName: filename });
        if (request !== listFileRequest) return;
        if (textarea) textarea.value = content;
        updateFileStats();
        updateLineNumbers();
      } catch (e) {
        if (request !== listFileRequest) return;
        if (textarea) textarea.value = '';
        updateFileStats();
        updateLineNumbers();
      } finally {
        if (request === listFileRequest && spinner) spinner.style.display = 'none';
      }
    }, 100);
  }

  // Считает строки без создания массива; при stopAfter останавливается сразу после превышения лимита.
  function countLines(text, stopAfter) {
    let lines = 1;
    for (let i = 0; i < text.length; i++) {
      if (text.charCodeAt(i) === 10) {
        lines++;
        if (stopAfter && lines > stopAfter) return lines;
      }
    }
    return lines;
  }

  const MAX_RENDERED_LINES = 50000;
  let lastRenderedLines = 1;

  function resetLineNumbersGutter() {
    const gutter = $id('lineNumbers');
    if (!gutter) return;
    gutter.textContent = '1';
    gutter.classList.remove('is-huge');
    lastRenderedLines = 1;
  }

  function updateLineNumbers() {
    const textarea = $id('fileContent');
    const gutter = $id('lineNumbers');
    if (!textarea || !gutter) return;

    const lines = countLines(textarea.value, MAX_RENDERED_LINES);

    if (lines > MAX_RENDERED_LINES) {
      if (!gutter.classList.contains('is-huge')) {
        gutter.classList.add('is-huge');
        gutter.textContent = 'Слишком большой файл';
        lastRenderedLines = -1;
      }
    } else {
      if (gutter.classList.contains('is-huge')) gutter.classList.remove('is-huge');
      if (lastRenderedLines !== lines) {
        gutter.textContent = Array.from({ length: lines }, (_, i) => i + 1).join('\n');
        lastRenderedLines = lines;
      }
    }
    gutter.scrollTop = textarea.scrollTop;
  }

  $id('fileContent').addEventListener('scroll', () => {
    $id('lineNumbers').scrollTop = $id('fileContent').scrollTop;
  });

  // Один проход по тексту: строки и непустые фрагменты (аналог /\S+/g) без массивов.
  function measureText(text) {
    let lines = 1;
    let nonEmpty = 0;
    let inWord = false;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      if (c === 10) lines++;
      const isSpace = c === 32 || (c >= 9 && c <= 13) || c === 160 || c === 0x2028 || c === 0x2029 || c === 0xfeff;
      if (isSpace) {
        if (inWord) { nonEmpty++; inWord = false; }
      } else {
        inWord = true;
      }
    }
    if (inWord) nonEmpty++;
    return { lines, nonEmpty };
  }

  let statsTimeout;
  function updateFileStats() {
    clearTimeout(statsTimeout);
    statsTimeout = setTimeout(() => {
      const textarea = $id('fileContent');
      if (!textarea) return;
      const { lines, nonEmpty } = measureText(textarea.value);
      $id('fileStats').textContent = `Строк: ${lines} · непустых: ${nonEmpty}`;
      updateLineNumbers();
    }, 400);
  }

  const AUTO_VALIDATE_LINES_LIMIT = 20000;
  let autoValidateTimeout;
  $id('fileContent').addEventListener('input', () => {
    updateFileStats();
    clearTimeout(autoValidateTimeout);

    $id('editorContainer').classList.remove('has-error');
    $id('errorIndicator').classList.remove('show');

    autoValidateTimeout = setTimeout(async () => {
      if (!state.currentListFile) return;
      const content = $id('fileContent').value;
      if (!content) return;
      // Большие файлы на лету не валидируем — только по кнопке «Очистить и проверить».
      if (countLines(content, AUTO_VALIDATE_LINES_LIMIT) > AUTO_VALIDATE_LINES_LIMIT) return;
      const isIp = state.currentListFile.toLowerCase().includes('ipset');
      const errors = await invoke('validate_list', { content, isIpList: isIp });
      // Пока шёл вызов, текст уже мог измениться: старые ошибки к новому
      // содержимому не относятся.
      if ($id('fileContent').value !== content) return;
      if (errors.length > 0) {
        $id('editorContainer').classList.add('has-error');
        $id('errorIndicator').classList.add('show');
      }
    }, 1500);
  });

  let searchMatches = [];
  let currentMatchIndex = -1;

  $id('searchBtn').onclick = () => {
    const query = $id('searchInput').value.trim();
    const textarea = $id('fileContent');
    if (!query) return;

    const text = textarea.value.toLowerCase();
    const searchStr = query.toLowerCase();
    searchMatches = [];

    let pos = text.indexOf(searchStr);
    while (pos !== -1) {
      searchMatches.push(pos);
      pos = text.indexOf(searchStr, pos + 1);
    }

    if (searchMatches.length > 0) {
      currentMatchIndex = 0;
      jumpToMatch();
    } else {
      showToast('Совпадений не найдено.', 'info');
    }
  };

  $id('searchNextBtn').onclick = () => {
    if (searchMatches.length === 0) return;
    currentMatchIndex = (currentMatchIndex + 1) % searchMatches.length;
    jumpToMatch();
  };

  $id('searchInput').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') $id('searchBtn').click();
  });

  function jumpToMatch() {
    const textarea = $id('fileContent');
    const query = $id('searchInput').value.trim();
    const index = searchMatches[currentMatchIndex];

    if (index === undefined || index < 0) return;

    textarea.focus();
    textarea.setSelectionRange(index, index + query.length);

    // Принудительный скролл (нативный в WebView2 иногда ломается на больших файлах)
    const style = window.getComputedStyle(textarea);
    let lineHeight = parseFloat(style.lineHeight);
    if (isNaN(lineHeight)) lineHeight = parseFloat(style.fontSize) * 1.5;
    const paddingTop = parseFloat(style.paddingTop) || 0;

    const textBefore = textarea.value.substring(0, index);
    let linesBefore = 0;
    for (let i = 0; i < textBefore.length; i++) {
      if (textBefore.charCodeAt(i) === 10) linesBefore++;
    }

    const targetScroll = (linesBefore * lineHeight) + paddingTop - (textarea.clientHeight / 2) + (lineHeight / 2);

    textarea.scrollTop = Math.max(0, targetScroll);
    $id('lineNumbers').scrollTop = textarea.scrollTop;
  }

  $id('fileLog').addEventListener('click', (e) => {
    if (e.target.classList.contains('error-link')) {
      const lineNum = parseInt(e.target.dataset.line);
      if (!lineNum) return;

      const textarea = $id('fileContent');
      const lines = textarea.value.split('\n');
      let charIndex = 0;
      for (let i = 0; i < lineNum - 1; i++) {
        charIndex += lines[i].length + 1;
      }
      const lineLength = lines[lineNum - 1] ? lines[lineNum - 1].length : 0;

      textarea.focus();
      textarea.setSelectionRange(charIndex, charIndex + lineLength);
    }
  });

  $id('cleanValidateBtn').onclick = async () => {
    if (!state.currentListFile) return;
    const content = $id('fileContent').value;
    const isIp = state.currentListFile.toLowerCase().includes('ipset');

    $id('fileLog').innerHTML = '';
    let result;
    try {
      result = await invoke('clean_and_validate', { content, isIpList: isIp });
    } catch (e) {
      logTo($id('fileLog'), 'Ошибка очистки: ' + e, 'err');
      showToast('Ошибка очистки списка: ' + e, 'error');
      return;
    }
    const [cleanedText, errors, removedCount] = result;

    $id('fileContent').value = cleanedText;
    updateFileStats();
    updateLineNumbers();

    if (errors.length === 0) {
      $id('editorContainer').classList.remove('has-error');
      $id('errorIndicator').classList.remove('show');

      if (removedCount > 0) {
        logTo($id('fileLog'), `Список очищен. Удалено дублей и мусора: ${removedCount}. Ошибок нет.`, 'ok');
      } else {
        logTo($id('fileLog'), 'Список уже чистый. Ошибок нет.', 'ok');
      }
    } else {
      $id('editorContainer').classList.add('has-error');
      $id('errorIndicator').classList.add('show');

      if (removedCount > 0) {
        logTo($id('fileLog'), `Очищено, удалено дублей: ${removedCount}. Найдено ошибок: ${errors.length}. Нажмите на ошибку, чтобы перейти к строке.`, 'err');
      } else {
        logTo($id('fileLog'), `Найдено ошибок: ${errors.length}. Нажмите на ошибку, чтобы перейти к строке.`, 'err');
      }

      errors.forEach(err => {
        const match = err.match(/Строка (\d+):/);
        if (match) {
          const line = match[1];
          const link = document.createElement('span');
          link.className = 'error-link';
          link.dataset.line = line;
          link.textContent = err;
          logTo($id('fileLog'), link, 'warn');
        } else { logTo($id('fileLog'), err, 'warn'); }
      });
    }
  };

  $id('consolidateBtn').onclick = async () => {
    if (!state.currentListFile) return showToast('Сначала выберите файл в левой панели.', 'info');
    const content = $id('fileContent').value;
    if (!content.trim()) return showToast('Файл пуст — сжимать нечего.', 'info');

    const btn = $id('consolidateBtn');
    btn.disabled = true;
    try {
      const [text, removed] = await invoke('consolidate_subdomains', { content });
      $id('fileContent').value = text;
      updateFileStats();
      updateLineNumbers();

      if (removed > 0) {
        logTo($id('fileLog'), `Поддомены сжаты. Удалено строк: ${removed}.`, 'ok');
        showToast(`Поддомены сжаты. Удалено строк: ${removed}.`, 'success');
      } else {
        logTo($id('fileLog'), 'Поддомены уже сжаты. Изменений нет.', 'ok');
        showToast('Поддомены уже сжаты.', 'info');
      }
    } catch (e) {
      logTo($id('fileLog'), 'Ошибка сжатия: ' + e, 'err');
      showToast('Ошибка сжатия: ' + String(e), 'error');
    } finally {
      btn.disabled = false;
    }
  };

  $id('checkDomainsBtn').onclick = async () => {
    if (!state.currentListFile) return showToast('Сначала выберите файл в левой панели.', 'info');
    const content = $id('fileContent').value;
    if (!content.trim()) return showToast('Файл пуст — проверять нечего.', 'info');

    const btn = $id('checkDomainsBtn');
    const spinner = $id('checkDomainsSpinner');
    btn.disabled = true;
    btn.classList.add('is-busy');
    if (spinner) spinner.hidden = false;
    logTo($id('fileLog'), 'Проверка доступности доменов…', '');

    try {
      const report = await invoke('check_dead_domains', { content });
      const checked = (report && report.checked) || 0;
      const dead = (report && report.dead) || [];

      if (checked === 0) {
        logTo($id('fileLog'), 'В файле нет доменов для проверки.', 'warn');
        showToast('В файле нет доменов для проверки.', 'info');
        return;
      }
      if (dead.length === 0) {
        logTo($id('fileLog'), `Все ${checked} доменов отвечают.`, 'ok');
        showToast(`Все ${checked} доменов отвечают.`, 'success');
        return;
      }

      const shown = dead.slice(0, 15).map(d => escapeHtml(d)).join(', ');
      const more = dead.length > 15 ? ` и ещё ${dead.length - 15}` : '';
      logTo($id('fileLog'), `Проверено ${checked}. Не отвечают ${dead.length}: ${shown}${more}.`, 'err');
      showToast(`Не отвечают ${dead.length} из ${checked} доменов.`, 'error');
    } catch (e) {
      logTo($id('fileLog'), 'Ошибка проверки: ' + e, 'err');
      showToast('Ошибка проверки доменов: ' + String(e), 'error');
    } finally {
      btn.disabled = false;
      btn.classList.remove('is-busy');
      if (spinner) spinner.hidden = true;
    }
  };

  $id('quickAddBtn').onclick = async () => {
    const input = $id('quickInput');
    const raw = input.value.trim();
    if (!raw) return;
    if (!state.currentListFile) return showToast('Сначала выберите файл в левой панели.', 'info');

    let parsed;
    try {
      parsed = await invoke('smart_parse_domains', { input: raw });
    } catch (e) {
      logTo($id('fileLog'), 'Ошибка разбора: ' + e, 'err');
      showToast('Ошибка разбора доменов: ' + e, 'error');
      return;
    }
    const [valid, invalid, converted] = parsed;

    const textarea = $id('fileContent');
    let lines = textarea.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const seen = new Set(lines.map(s => s.toLowerCase()));
    let added = 0;

    valid.forEach(item => {
      if (!seen.has(item.toLowerCase())) { seen.add(item.toLowerCase()); lines.push(item); added++; }
    });

    lines.sort();
    textarea.value = lines.join('\n') + '\n';
    input.value = '';
    updateFileStats();
    updateLineNumbers();

    $id('fileLog').innerHTML = '';
    if (added > 0) logTo($id('fileLog'), `Добавлено: ${added}`, 'ok');
    if (converted > 0) logTo($id('fileLog'), `Домены .рф сконвертированы в Punycode: ${converted}`, 'ok');
    if (invalid.length > 0) logTo($id('fileLog'), `Пропущено невалидных: ${invalid.length} (${invalid.join(', ')})`, 'err');
  };

  $id('quickInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      $id('quickAddBtn').click();
    }
  });

  const saveFileBtn = $id('saveFileBtn');
  if (saveFileBtn) {
    saveFileBtn.onclick = async () => {
      if (!state.currentListFile || !state.activeVersion) return;
      saveFileBtn.disabled = true;
      try {
        const resultMsg = await invoke('write_list_file', {
          rootPath: state.rootPath,
          versionPath: state.activeVersion.path,
          fileName: state.currentListFile,
          content: $id('fileContent').value
        });
        logTo($id('fileLog'), resultMsg, 'ok');
        const content = await invoke('read_list_file', { versionPath: state.activeVersion.path, fileName: state.currentListFile });
        $id('fileContent').value = content;
        updateFileStats();
        updateLineNumbers();
      } catch(e) { logTo($id('fileLog'), 'Ошибка: ' + e, 'err'); }
      finally { saveFileBtn.disabled = false; }
    };
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!saveFileBtn.disabled) saveFileBtn.click();
      }
    });
  }

  let oldDir = null, newDir = null;
  $id('pickOld').onclick = async () => { oldDir = await open({ directory: true }); if (oldDir) $id('oldName').textContent = oldDir; $id('mergeBtn').disabled = !(oldDir && newDir); };
  $id('pickNew').onclick = async () => { newDir = await open({ directory: true }); if (newDir) $id('newName').textContent = newDir; $id('mergeBtn').disabled = !(oldDir && newDir); };
  $id('mergeBtn').onclick = async () => {
    if (!oldDir || !newDir) return;
    try {
      await invoke('merge_folders', { src: oldDir, dst: newDir });
      logTo($id('log'), 'Папки объединены', 'ok');
    } catch (e) {
      showToast('Не удалось объединить папки: ' + e, 'error');
    }
  };

  function renderVersions() {
    if (!$id('versionsList')) return;
    $id('versionsList').innerHTML = state.versions.map(v => {
      const active = state.activeVersion?.name === v.name;
      const meta = [
        v.has_service ? 'service.bat' : null,
        v.has_winws ? 'winws.exe/winws2.exe' : null,
        v.has_lists ? 'lists' : null
      ].filter(Boolean).map(x => `<span>${x}</span>`).join('');
      return `
      <div class="version-card ${active ? 'active' : ''}">
        <div class="head">
          <span class="name">${escapeHtml(v.name)}</span>
          ${active ? '<span class="vbadge">Активна</span>' : ''}
          <div class="actions">${!active ? `<button class="btn btn-secondary btn-sm activate-btn" data-version="${escapeHtml(v.name)}" type="button">Активировать</button>` : ''}</div>
        </div>
        <div class="version-meta">${meta}</div>
      </div>`;
    }).join('');
    $id('versionsList').querySelectorAll('.activate-btn').forEach(btn => {
      btn.onclick = () => window.activate(btn.dataset.version);
    });
  }

  window.activate = async (name) => {
    state.activeVersion = state.versions.find(v => v.name === name);
    try {
      await scanVersions(name);
    } catch (e) {
      showToast('Не удалось переключить версию: ' + e, 'error');
    }
  };

  const updateZapretBtn = $id('updateZapretBtn');
  let zapretUpdateNotified = null;
  let zapretUpdateTimer = null;

  // Тихая проверка сборки Zapret: подпись кнопки и тост с действием «Обновить».
  async function checkZapretUpdate({ silent = true } = {}) {
    if (!state.activeVersion) return;
    try {
      const [local, remote] = await withTimeout(
        invoke('check_zapret_version', { versionPath: state.activeVersion.path }),
        5000,
        'Сервер не отвечает'
      );
      const label = $id('updateZapretLabel');
      if (!remote || local === remote) {
        zapretUpdateNotified = null;
        if (label) label.textContent = 'Обновить Zapret';
        return;
      }
      if (label) label.textContent = `Обновить Zapret · ${remote}`;
      if (zapretUpdateNotified === remote) return;
      zapretUpdateNotified = remote;
      showToast(`Доступна новая сборка Zapret ${remote} (у вас ${local}).`, 'info', {
        timeout: 60000,
        actionLabel: 'Обновить',
        onAction: () => runZapretUpdate(),
      });
    } catch (err) {
      if (!silent) showToast('Не удалось проверить обновления Zapret: ' + String(err), 'error');
    }
  }

  // Старт + раз в 6 часов: без этого о новой сборке никто не узнавал.
  function scheduleZapretUpdateCheck(delay = 4000) {
    clearTimeout(zapretUpdateTimer);
    zapretUpdateTimer = null;
    zapretUpdateTimer = setTimeout(async () => {
      zapretUpdateTimer = null;
      await checkZapretUpdate({ silent: true });
      scheduleZapretUpdateCheck(6 * 60 * 60 * 1000);
    }, delay);
  }

  async function runZapretUpdate() {
    if (!state.activeVersion) return showToast('Сначала выберите версию.', 'info');
    if (!updateZapretBtn) return;

    updateZapretBtn.disabled = true;
    $id('updateZapretLabel').textContent = 'Проверка версии';

    try {
      const [local, remote] = await withTimeout(
        invoke('check_zapret_version', { versionPath: state.activeVersion.path }),
        5000,
        'Сервер не отвечает'
      );

      if (local === remote) {
        showToast(`У вас самая свежая версия: ${local}`, 'success');
        return;
      }

      if (!(await showConfirm(`Найдена новая версия.\nУ вас: ${local}\nДоступна: ${remote}\n\nСкачать, распаковать и перенести настройки?`))) return;

      const oldName = state.activeVersion.name;
      const oldPath = state.activeVersion.path;
      $id('updateZapretLabel').textContent = 'Скачивание';

      const newDirName = await invoke('download_zapret', { rootPath: state.rootPath, activeName: oldName, newVersion: remote });
      zapretUpdateNotified = null;
      await scanVersions(newDirName);
      $id('updateZapretLabel').textContent = 'Обновить Zapret';

      // Служба всё ещё указывает на старый каталог. Пока она не переустановлена
      // на новой версии, удалять старую папку нельзя — иначе служба сломается.
      const safeToDeleteOld = await offerServiceReinstallAfterUpdate();
      if (safeToDeleteOld) {
        if (await showConfirm(`Обновлено до ${remote}.\nУдалить старую версию (${oldName})?`)) {
          await invoke('delete_version', { rootPath: state.rootPath, versionPath: oldPath });
          await scanVersions(newDirName);
        }
      } else {
        logTo($id('versionsLog'),
          `Старая версия ${oldName} оставлена: служба может на неё ссылаться.`,
          'info');
      }
    } catch(e) {
      showToast('Ошибка обновления: ' + e, 'error');
    } finally {
      updateZapretBtn.disabled = false;
      $id('updateZapretLabel').textContent = 'Обновить Zapret';
    }
  }

  if (updateZapretBtn) updateZapretBtn.onclick = () => runZapretUpdate();

  // ---- Переустановка службы после обновления Zapret -----------------------
  const reinstallServiceBtn = $id('reinstallServiceBtn');

  // Возвращает true, если старую версию можно удалять: службы нет либо она
  // успешно переустановлена на новой версии. Если пользователь отказался или
  // стратегия не найдена — false, чтобы не сломать службу удалением папки.
  async function offerServiceReinstallAfterUpdate() {
    let strategy = null;
    try {
      strategy = await invoke('get_installed_strategy');
    } catch (e) {
      logTo($id('versionsLog'), 'Не удалось прочитать стратегию службы: ' + e, 'err');
      return false;
    }
    if (!strategy) return true;

    const ok = await showConfirm(
      `Обновление установлено.\n\n` +
      `Переустановить службу Zapret на версии «${state.activeVersion.name}»?\n` +
      `Стратегия из реестра: ${strategy}\n\n` +
      `Потребуется подтверждение администратора.`
    );
    if (!ok) return false;
    return reinstallService({ ask: false });
  }

  async function reinstallService({ ask = true } = {}) {
    if (!state.activeVersion) {
      showToast('Сначала выберите версию.', 'info');
      return false;
    }
    if (reinstallServiceBtn && reinstallServiceBtn.disabled) return false;

    let strategy = null;
    try {
      strategy = await invoke('get_installed_strategy');
    } catch (e) {
      showToast('Не удалось прочитать установленную стратегию: ' + e, 'error');
      return false;
    }
    if (!strategy) {
      showToast(
        'Служба Zapret не установлена или её стратегия неизвестна. Сначала установите службу.',
        'info'
      );
      return false;
    }

    if (ask) {
      const ok = await showConfirm(
        `Переустановить службу Zapret на версии «${state.activeVersion.name}»?\n\n` +
        `Стратегия из реестра: ${strategy}\n\n` +
        `Потребуется подтверждение администратора.`
      );
      if (!ok) return false;
    }

    const label = $id('reinstallServiceLabel');
    const spinner = $id('reinstallServiceSpinner');
    const log = $id('versionsLog');
    if (reinstallServiceBtn) reinstallServiceBtn.disabled = true;
    if (spinner) spinner.hidden = false;
    if (label) label.textContent = 'Переустановка…';
    logTo(log, `Переустановка службы: стратегия «${strategy}»`, 'info');

    try {
      await invoke('reinstall_service', {
        versionPath: state.activeVersion.path,
        strategyName: strategy,
      });
      logTo(log, `Служба переустановлена на версии «${state.activeVersion.name}».`, 'ok');
      showToast('Служба переустановлена.', 'success');
      setTimeout(checkRunning, 2000);
      return true;
    } catch (e) {
      logTo(log, 'Переустановка: ' + e, 'err');
      showToast('Переустановка не выполнена: ' + e, 'error');
      return false;
    } finally {
      if (reinstallServiceBtn) reinstallServiceBtn.disabled = false;
      if (spinner) spinner.hidden = true;
      if (label) label.textContent = 'Переустановить';
    }
  }

  if (reinstallServiceBtn) reinstallServiceBtn.onclick = () => reinstallService();

  // ---- Сеть: DNS, DoH и блокировка QUIC ----
  const DNS_PRESETS = {
    cloudflare: { dns1: '1.1.1.1', dns2: '1.0.0.1', name: 'Cloudflare' },
    google: { dns1: '8.8.8.8', dns2: '8.8.4.4', name: 'Google' },
    quad9: { dns1: '9.9.9.9', dns2: '149.112.112.112', name: 'Quad9' },
    adguard: { dns1: '94.140.14.14', dns2: '94.140.15.15', name: 'AdGuard' }
  };

  function isValidDnsAddress(value) {
    const text = String(value || '').trim();
    if (!text) return false;
    if (text.includes(':')) return /^[0-9a-fA-F:]+$/.test(text);
    const parts = text.split('.');
    return parts.length === 4
      && parts.every(part => /^\d{1,3}$/.test(part) && Number(part) <= 255);
  }

  function syncDnsCustomVisibility() {
    const custom = $id('dnsPreset').value === 'custom';
    $id('dnsCustomFields').hidden = !custom;
    if (custom) $id('dnsCustom1').focus();
  }

  async function refreshDnsInterfaces(preferred) {
    const select = $id('dnsInterface');
    if (!select) return;
    let interfaces = [];
    try { interfaces = await invoke('list_network_interfaces'); } catch { interfaces = []; }
    if (!Array.isArray(interfaces) || !interfaces.length) interfaces = ['Ethernet', 'Wi-Fi'];

    const previous = preferred || select.value;
    select.innerHTML = interfaces
      .map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`)
      .join('');
    if (previous && interfaces.includes(previous)) select.value = previous;
    await refreshDnsState();
  }

  async function refreshDnsState() {
    const select = $id('dnsInterface');
    const label = $id('dnsCurrent');
    if (!select || !label) return;
    const name = select.value;
    if (!name) { label.textContent = 'Текущие DNS: —'; return; }
    try {
      const servers = await invoke('get_dns_state', { interfaceName: name });
      label.textContent = Array.isArray(servers) && servers.length
        ? `Текущие DNS: ${servers.join(', ')}`
        : 'Текущие DNS: автоматически (DHCP)';
    } catch {
      label.textContent = 'Текущие DNS: не удалось получить';
    }
  }

  async function syncQuicState() {
    try {
      const enabled = await invoke('get_quic_block_state');
      $id('quicBlock').checked = !!enabled;
      $id('quicBlockLabel').textContent = enabled ? 'Включено' : 'Выключено';
    } catch { /* состояние недоступно — оставляем как есть */ }
  }

  async function loadNetworkTab() {
    const select = $id('dnsInterface');
    const hint = $id('dnsCurrent');
    const refreshBtn = $id('dnsRefreshBtn');
    const spinner = $id('dnsRefreshSpinner');
    // Оба вызова — отдельные процессы PowerShell (до 4 с каждый): без индикации
    // вкладка выглядит пустой и кажется, что кнопки не работают.
    if (select) select.disabled = true;
    if (refreshBtn) refreshBtn.disabled = true;
    if (spinner) spinner.hidden = false;
    if (hint) hint.textContent = 'Текущие DNS: загрузка…';
    try {
      await Promise.all([refreshDnsInterfaces(), syncQuicState()]);
    } catch (e) {
      // Раньше reject уходил в unhandled rejection и поля оставались без данных.
      if (hint) hint.textContent = 'Текущие DNS: не удалось получить';
      showToast('Не удалось загрузить настройки сети: ' + e, 'error');
    } finally {
      if (select) select.disabled = false;
      if (refreshBtn) refreshBtn.disabled = false;
      if (spinner) spinner.hidden = true;
      syncDnsCustomVisibility();
    }
  }

  async function loadDiagnosticsTab() {
    const box = $id('diagLog');
    const spinner = $id('diagSpinner');
    const button = $id('diagRefreshBtn');
    if (!box) return;
    if (button) button.disabled = true;
    if (spinner) spinner.hidden = false;
    try {
      const lines = await invoke('get_log_tail', { lines: 200 });
      box.textContent = Array.isArray(lines) && lines.length
        ? lines.join('\n')
        : 'Лог пуст: свитчер ещё не запускался или событий не было.';
      box.scrollTop = box.scrollHeight;
    } catch (e) {
      box.textContent = 'Не удалось прочитать лог: ' + e;
    } finally {
      if (button) button.disabled = false;
      if (spinner) spinner.hidden = true;
    }
  }

  $id('diagRefreshBtn').onclick = () => loadDiagnosticsTab();
  $id('diagOpenBtn').onclick = async () => {
    try {
      await invoke('open_switcher_log');
    } catch (e) {
      showToast(String(e), 'error');
    }
  };
  $id('diagCopyBtn').onclick = async () => {
    const text = $id('diagLog')?.textContent || '';
    try {
      await navigator.clipboard.writeText(text);
      showToast('Лог скопирован в буфер обмена', 'success');
    } catch {
      showToast('Не удалось скопировать: выделите текст вручную', 'error');
    }
  };

  $id('dnsRefreshBtn').onclick = () => loadNetworkTab();
  $id('dnsInterface').onchange = () => refreshDnsState();
  $id('dnsPreset').onchange = () => syncDnsCustomVisibility();

  $id('dnsApplyBtn').onclick = async () => {
    const interfaceName = $id('dnsInterface').value;
    if (!interfaceName) return showToast('Выберите сетевое подключение', 'error');

    const presetKey = $id('dnsPreset').value;
    const doh = $id('dnsDoh').checked;
    let dns1;
    let dns2;
    let presetName;

    if (presetKey === 'custom') {
      dns1 = ($id('dnsCustom1').value || '').trim();
      dns2 = ($id('dnsCustom2').value || '').trim();
      if (!isValidDnsAddress(dns1)) {
        return showToast('Укажите корректный основной DNS, например 1.1.1.1', 'error');
      }
      if (dns2 && !isValidDnsAddress(dns2)) {
        return showToast('Дополнительный DNS указан неверно', 'error');
      }
      presetName = 'Свой DNS';
    } else {
      const preset = DNS_PRESETS[presetKey] || DNS_PRESETS.cloudflare;
      dns1 = preset.dns1;
      dns2 = preset.dns2;
      presetName = preset.name;
    }

    const button = $id('dnsApplyBtn');
    const spinner = $id('dnsSpinner');
    button.disabled = true;
    spinner.hidden = false;
    try {
      await invoke('set_dns', { interfaceName, dns1, dns2: dns2 || null, doh });
      showToast(`DNS ${presetName} применён${doh ? ' (DoH)' : ''}`, 'success');
      logTo($id('networkLog'), `DNS ${presetName}: ${dns1}${dns2 ? ', ' + dns2 : ''}${doh ? ' + DoH' : ''}`, 'ok');
      await refreshDnsState();
    } catch (e) {
      showToast('Не удалось изменить DNS: ' + e, 'error');
    } finally {
      button.disabled = false;
      spinner.hidden = true;
    }
  };

  $id('dnsResetBtn').onclick = async () => {
    const button = $id('dnsResetBtn');
    if (button.disabled) return;
    const interfaceName = $id('dnsInterface').value;
    if (!interfaceName) return showToast('Выберите сетевое подключение', 'error');
    button.disabled = true;
    try {
      await invoke('reset_dns', { interfaceName });
      showToast('DNS сброшен на автоматический', 'success');
      logTo($id('networkLog'), 'DNS сброшен на DHCP', 'ok');
      await refreshDnsState();
    } catch (e) {
      showToast('Не удалось сбросить DNS: ' + e, 'error');
    } finally {
      button.disabled = false;
    }
  };

  $id('quicBlock').onchange = async (event) => {
    const enabled = event.target.checked;
    const input = event.target;
    const label = $id('quicBlockLabel');
    input.disabled = true;
    label.textContent = enabled ? 'Включаем…' : 'Выключаем…';
    try {
      await invoke('toggle_quic_block', { enable: enabled });
      label.textContent = enabled ? 'Включено' : 'Выключено';
      showToast(enabled ? 'QUIC заблокирован (UDP 80/443)' : 'Блокировка QUIC снята', 'success');
      logTo($id('networkLog'), enabled ? 'Правило брандмауэра QUIC добавлено' : 'Правило брандмауэра QUIC удалено', 'ok');
    } catch (e) {
      input.checked = !enabled;
      label.textContent = enabled ? 'Выключено' : 'Включено';
      showToast('Не удалось изменить правило: ' + e, 'error');
    } finally {
      input.disabled = false;
    }
  };

  // ---- Hosts ----
  function hostsEntryLooksValid(entry) {
    return /^\s*(?:#.*|[0-9a-fA-F:.%]+\s+\S+.*)$/.test(entry);
  }

  function renderHosts() {
    const list = $id('hostsList');
    if (!list) return;
    if (!state.hostsEntries.length) {
      list.innerHTML = '<div class="exception-empty">Записей нет</div>';
      return;
    }
    list.innerHTML = state.hostsEntries.map((entry, index) => `
      <div class="exception-row">
        <span>${escapeHtml(entry)}</span>
        <button class="icon-btn" type="button" data-host-remove="${index}" title="Удалить запись">
          <svg class="icon"><use href="#i-x"></use></svg>
        </button>
      </div>`).join('');
  }

  function addHostsEntry() {
    const input = $id('hostsEntry');
    const value = (input.value || '').trim();
    if (!value) return;
    if (!hostsEntryLooksValid(value)) {
      return showToast('Формат: IP и домен, например 1.2.3.4 example.com', 'error');
    }
    if (state.hostsEntries.some(entry => entry.toLowerCase() === value.toLowerCase())) {
      return showToast('Такая запись уже есть', 'info');
    }
    state.hostsEntries.push(value);
    input.value = '';
    renderHosts();
  }

  async function loadHostsTab() {
    try {
      const data = await invoke('read_hosts');
      state.hostsEntries = Array.isArray(data.entries) ? data.entries : [];
      $id('hostsPath').textContent = data.path || '';
      renderHosts();
    } catch (e) {
      showToast('Не удалось прочитать hosts: ' + e, 'error');
    }
  }

  $id('hostsAddBtn').onclick = () => addHostsEntry();
  $id('hostsEntry').onkeydown = (event) => {
    if (event.key === 'Enter') { event.preventDefault(); addHostsEntry(); }
  };
  $id('hostsList').onclick = (event) => {
    const button = event.target.closest('[data-host-remove]');
    if (!button) return;
    const index = Number(button.dataset.hostRemove);
    if (!Number.isInteger(index) || index < 0) return;
    state.hostsEntries.splice(index, 1);
    renderHosts();
  };
  $id('hostsApplyBtn').onclick = async () => {
    const button = $id('hostsApplyBtn');
    if (button.disabled) return;
    const spinner = $id('hostsSpinner');
    const label = $id('hostsApplyLabel');
    button.disabled = true;
    spinner.hidden = false;
    label.textContent = 'Применение…';
    try {
      await invoke('update_hosts', { entries: state.hostsEntries });
      showToast('hosts обновлён', 'success');
      await loadHostsTab();
    } catch (e) {
      showToast('Не удалось обновить hosts: ' + e, 'error');
    } finally {
      button.disabled = false;
      spinner.hidden = true;
      label.textContent = 'Применить';
    }
  };
  $id('hostsReloadBtn').onclick = () => loadHostsTab();
  $id('hostsAutoBtn').onclick = async () => {
    const button = $id('hostsAutoBtn');
    if (button.disabled) return;
    const spinner = $id('hostsAutoSpinner');
    const label = $id('hostsAutoLabel');
    button.disabled = true;
    spinner.hidden = false;
    label.textContent = 'Обновление…';
    try {
      const result = await invoke('auto_update_hosts');
      showToast(typeof result === 'string' && result ? result : 'hosts обновлён из Zapret', 'success');
      await loadHostsTab();
    } catch (e) {
      showToast('Не удалось авто-обновить hosts: ' + e, 'error');
    } finally {
      button.disabled = false;
      spinner.hidden = true;
      label.textContent = 'Авто-обновить из Zapret';
    }
  };

  // ---- Инструменты ----
  function isTgwsTool(name) {
    return /^tgwsproxy.*\.exe$/i.test(String(name || ''));
  }

  function renderTools() {
    const list = $id('toolsList');
    if (!list) return;
    if (!state.tools.length) {
      list.innerHTML = '<div class="exception-empty">В папке сборки нет exe-файлов</div>';
      return;
    }
    list.innerHTML = state.tools.map(name => {
      const running = state.toolProcesses.filter(p => String(p.name).toLowerCase() === name.toLowerCase());
      const badge = running.length
        ? `<span class="vbadge">PID ${running.map(p => p.pid).join(', ')}</span>`
        : '<span class="vbadge muted">не запущен</span>';
      const configButton = isTgwsTool(name)
        ? `<button class="btn btn-secondary btn-sm" type="button" data-tool-config="${escapeHtml(name)}">Настройки</button>`
        : '';
      const action = running.length
        ? `<button class="btn btn-danger btn-sm" type="button" data-tool-stop="${running.map(p => p.pid).join(',')}">Остановить</button>`
        : `<button class="btn btn-secondary btn-sm" type="button" data-tool-start="${escapeHtml(name)}">Запустить</button>`;
      return `<div class="exception-row"><span>${escapeHtml(name)} ${badge}</span><span class="inline-field">${configButton}${action}</span></div>`;
    }).join('');
  }

  async function loadToolsTab() {
    const list = $id('toolsList');
    if (!list) return;
    if (!state.activeVersion) {
      list.innerHTML = '<div class="exception-empty">Сначала выберите активную версию во вкладке «Версии»</div>';
      return;
    }
    list.innerHTML = '<div class="exception-empty">Загрузка…</div>';
    try {
      const [tools, running] = await Promise.all([
        invoke('list_tools', { versionPath: state.activeVersion.path }),
        invoke('find_tool_processes', { versionPath: state.activeVersion.path })
      ]);
      state.tools = Array.isArray(tools) ? tools : [];
      state.toolProcesses = Array.isArray(running) ? running : [];
      renderTools();
    } catch (e) {
      list.innerHTML = `<div class="exception-empty error-text">Ошибка: ${escapeHtml(e)}</div>`;
    }
  }

  $id('toolsRefreshBtn').onclick = () => loadToolsTab();
  $id('toolsList').onclick = async (event) => {
    const startButton = event.target.closest('[data-tool-start]');
    if (startButton) {
      if (!state.activeVersion) return;
      const exeName = startButton.dataset.toolStart;
      startButton.disabled = true;
      try {
        const pid = await invoke('start_tool', { versionPath: state.activeVersion.path, exeName });
        showToast(`${exeName} запущен (PID ${pid})`, 'success');
        await loadToolsTab();
      } catch (e) {
        startButton.disabled = false;
        showToast('Не удалось запустить: ' + e, 'error');
      }
      return;
    }

    const configButton = event.target.closest('[data-tool-config]');
    if (configButton) {
      await openTgwsModal();
      return;
    }

    const stopButton = event.target.closest('[data-tool-stop]');
    if (stopButton) {
      const pids = String(stopButton.dataset.toolStop)
        .split(',')
        .map(Number)
        .filter(pid => Number.isInteger(pid) && pid > 0);
      if (!pids.length) return;
      stopButton.disabled = true;
      let stopped = 0;
      for (const pid of pids) {
        try {
          await invoke('stop_tool', { pid });
          stopped++;
        } catch { /* процесс уже завершён */ }
      }
      showToast(
        stopped ? `Остановлено процессов: ${stopped}` : 'Процесс уже завершён',
        stopped ? 'success' : 'info'
      );
      await loadToolsTab();
    }
  };

  // ---- Настройки TgWsProxy ----
  function toggleTgwsDomainBlocks() {
    const worker = $id('tgwsWorkerEnabled');
    const user = $id('tgwsUserEnabled');
    $id('tgwsWorkerBlock').hidden = !worker?.checked;
    $id('tgwsUserBlock').hidden = !user?.checked;
  }

  function generateTgwsSecret() {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  }

  function parseTgwsDomains(value) {
    const result = [];
    for (const part of String(value || '').split(/[\s,;]+/)) {
      const domain = part.trim().replace(/\.+$/, '').toLowerCase();
      if (domain && !result.includes(domain)) result.push(domain);
    }
    return result;
  }

  function tgwsIsRunning() {
    return state.toolProcesses.some(p => isTgwsTool(p.name));
  }

  async function openTgwsModal() {
    try {
      const info = await invoke('get_tgws_config');
      $id('tgwsHost').value = info.host || '127.0.0.1';
      $id('tgwsPort').value = info.port || 1443;
      $id('tgwsSecret').value = info.secret || '';
      $id('tgwsCfproxy').checked = info.cfproxy !== false;
      $id('tgwsH2').checked = info.h2 !== false;
      $id('tgwsWorkerEnabled').checked = !!info.cfproxy_worker_enabled;
      $id('tgwsWorkerDomains').value = (info.cfproxy_worker_domain || []).join(', ');
      $id('tgwsUserEnabled').checked = !!info.cfproxy_user_domain_enabled;
      $id('tgwsUserDomains').value = (info.cfproxy_user_domain || []).join(', ');
      $id('tgwsNoSecure').checked = !!info.no_secure;
      $id('tgwsAutostart').checked = !!info.autostart;
      $id('tgwsCheckUpdates').checked = info.check_updates !== false;
      $id('tgwsPath').textContent = info.path || '';
      $id('tgwsSave').textContent = tgwsIsRunning() ? 'Сохранить и перезапустить' : 'Сохранить';
      toggleTgwsDomainBlocks();
      $id('tgwsModal').classList.add('is-open');
    } catch (e) {
      showToast('Не удалось прочитать настройки TgWsProxy: ' + e, 'error', { timeout: 8000 });
    }
  }

  function closeTgwsModal() {
    $id('tgwsModal').classList.remove('is-open');
  }

  async function saveTgwsConfig() {
    const port = Number($id('tgwsPort').value);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      showToast('Порт должен быть от 1 до 65535', 'error');
      return;
    }
    const config = {
      host: $id('tgwsHost').value.trim(),
      port,
      secret: $id('tgwsSecret').value.trim().toLowerCase(),
      cfproxy: $id('tgwsCfproxy').checked,
      h2: $id('tgwsH2').checked,
      cfproxy_worker_enabled: $id('tgwsWorkerEnabled').checked,
      cfproxy_worker_domain: parseTgwsDomains($id('tgwsWorkerDomains').value),
      cfproxy_user_domain_enabled: $id('tgwsUserEnabled').checked,
      cfproxy_user_domain: parseTgwsDomains($id('tgwsUserDomains').value),
      no_secure: $id('tgwsNoSecure').checked,
      autostart: $id('tgwsAutostart').checked,
      check_updates: $id('tgwsCheckUpdates').checked
    };
    const button = $id('tgwsSave');
    button.disabled = true;
    try {
      await invoke('save_tgws_config', { config });
      if (tgwsIsRunning() && state.activeVersion) {
        const pid = await invoke('restart_tgws', { versionPath: state.activeVersion.path });
        showToast(`Настройки сохранены, TgWsProxy перезапущен (PID ${pid})`, 'success', { timeout: 6000 });
      } else {
        showToast('Настройки сохранены. Запустите TgWsProxy, чтобы применить их.', 'success', { timeout: 6000 });
      }
      closeTgwsModal();
      await new Promise(resolve => setTimeout(resolve, 400));
      await loadToolsTab();
    } catch (e) {
      showToast('Не удалось сохранить настройки: ' + e, 'error', { timeout: 8000 });
    } finally {
      button.disabled = false;
    }
  }

  $id('tgwsGenerateSecret').onclick = () => {
    $id('tgwsSecret').value = generateTgwsSecret();
  };
  $id('tgwsWorkerEnabled').addEventListener('change', toggleTgwsDomainBlocks);
  $id('tgwsUserEnabled').addEventListener('change', toggleTgwsDomainBlocks);
  $id('tgwsCancel').onclick = closeTgwsModal;
  $id('tgwsSave').onclick = saveTgwsConfig;
  $id('tgwsModal').addEventListener('click', (event) => {
    if (event.target.id === 'tgwsModal') closeTgwsModal();
  });

  // ---- Blockcheck ----
  let blockcheckRunning = false;

  function openBlockcheckModal() {
    if (!state.activeVersion) return showToast('Сначала выберите активную версию', 'error');
    $id('blockcheckModal').classList.add('is-open');
    if (blockcheckRunning) {
      $id('blockcheckForm').hidden = true;
      $id('blockcheckProgress').hidden = false;
      $id('blockcheckStart').disabled = true;
      return;
    }
    $id('blockcheckForm').hidden = false;
    $id('blockcheckProgress').hidden = true;
    $id('blockcheckStart').disabled = false;
    $id('blockcheckDomains').focus();
  }

  function closeBlockcheckModal() {
    $id('blockcheckModal').classList.remove('is-open');
  }

  function renderBlockcheckStrategies(strategies) {
    const log = $id('versionsLog');
    if (!log) return;
    // Версия на момент показа: после переключения версии стратегия
    // должна сохраниться в ту сборку, для которой её нашли.
    const versionPath = state.activeVersion?.path;
    logTo(log, `Найдено стратегий: ${strategies.length}`, 'ok');

    strategies.slice(0, 10).forEach((command, index) => {
      const row = document.createElement('div');
      row.className = 'log-line';
      const preview = command.length > 160 ? command.slice(0, 160) + '…' : command;
      row.innerHTML = `<span class="mono-value">${escapeHtml(preview)}</span> `;

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn btn-secondary btn-sm';
      button.textContent = 'Сохранить .bat';
      button.onclick = async () => {
        if (!versionPath) return showToast('Сначала выберите активную версию', 'error');
        try {
          const path = await invoke('save_blockcheck_strategy', {
            versionPath,
            name: `blockcheck-${index + 1}`,
            command
          });
          showToast('Стратегия сохранена: ' + path, 'success', { timeout: 8000 });
        } catch (e) {
          showToast('Не удалось сохранить стратегию: ' + e, 'error');
        }
      };
      row.appendChild(button);
      // Лимит проверяем до добавления, как в logTo(): иначе строка на границе
      // вытесняла бы саму себя и список оставался на единицу короче.
      while (log.childElementCount >= LOG_DRAWER_LIMIT) log.firstElementChild.remove();
      log.appendChild(row);
    });
    syncLogDrawer();
    setLogDrawerOpen(true);
  }

  async function runBlockcheck() {
    if (!state.activeVersion) return showToast('Сначала выберите активную версию', 'error');
    if (blockcheckRunning) return;
    const raw = $id('blockcheckDomains').value || '';
    const domains = raw.split(/[,;\s]+/).map(item => item.trim()).filter(Boolean);
    if (!domains.length) return showToast('Укажите хотя бы один домен', 'error');

    blockcheckRunning = true;
    $id('blockcheckForm').hidden = true;
    $id('blockcheckProgress').hidden = false;
    $id('blockcheckStart').disabled = true;

    logTo($id('versionsLog'), `Blockcheck: проверяем ${domains.join(', ')}…`);
    try {
      const report = await invoke('run_blockcheck', {
        versionPath: state.activeVersion.path,
        domains
      });
      if (!report || typeof report !== 'object') throw new Error('Пустой ответ Blockcheck');

      const lines = String(report.log || '').split(/\r?\n/).filter(Boolean);
      lines.forEach(line => {
        // [WARN] (в том числе [DIAG][WARN]) — жёлтый, а не зелёный: раньше
        // предупреждение «уже запущен winws» подсвечивалось как успех.
        const cls = /\[fail\]|\[skip\]|blocked|error|ошибка/i.test(line)
          ? 'err'
          : (/\[warn\]/i.test(line)
            ? 'warn'
            : (/\[ok\]|summary/i.test(line) ? 'ok' : ''));
        logTo($id('versionsLog'), line, cls);
      });
      if (report.log_path) {
        logTo($id('versionsLog'), `Лог сохранён: ${report.log_path}`, 'info');
      }

      if (Array.isArray(report.strategies) && report.strategies.length) {
        renderBlockcheckStrategies(report.strategies);
        showToast(`Найдено стратегий: ${report.strategies.length}`, 'success');
      } else {
        showToast('Blockcheck завершён. Рабочие стратегии не найдены.', 'info', { timeout: 7000 });
      }
      closeBlockcheckModal();
    } catch (e) {
      showToast('Blockcheck не выполнен: ' + e, 'error');
      logTo($id('versionsLog'), 'Blockcheck: ' + e, 'err');
      $id('blockcheckForm').hidden = false;
      $id('blockcheckProgress').hidden = true;
    } finally {
      blockcheckRunning = false;
      $id('blockcheckStart').disabled = false;
    }
  }

  $id('runZapretTestsBtn').onclick = async () => {
    if (!state.activeVersion) {
      return showToast('Сначала выберите активную версию во вкладке «Версии».', 'info');
    }
    const button = $id('runZapretTestsBtn');
    if (button.disabled) return;
    const proceed = await showConfirm(
      'Тесты Zapret идут до 30 минут: winws останавливается и запускается заново, ' +
      'IPSet на время тестов переключается в режим any. ' +
      'Установленная служба zapret на время тестов снимается и затем возвращается. Продолжить?'
    );
    if (!proceed) return;
    const spinner = $id('zapretTestsSpinner');
    const label = $id('zapretTestsLabel');
    const log = $id('versionsLog');
    button.disabled = true;
    spinner.hidden = false;
    label.textContent = 'Тесты выполняются…';
    logTo(log, 'Запуск тестов Zapret…', 'info');
    try {
      const output = await invoke('run_zapret_tests', { versionPath: state.activeVersion.path });
      const lines = String(output || '').split(/\r?\n/).filter(Boolean);
      if (!lines.length) logTo(log, 'Тесты завершены без вывода.', 'info');
      lines.forEach(line => {
        const cls = /blocked|fail|error|ошибка/i.test(line)
          ? 'err'
          : (/\[ok\]|summary|winws|success/i.test(line) ? 'ok' : '');
        logTo(log, line, cls);
      });
      showToast('Тесты Zapret завершены', 'success');
    } catch (e) {
      showToast('Тесты Zapret не выполнены: ' + e, 'error');
      logTo(log, 'Тесты Zapret: ' + e, 'err');
    } finally {
      button.disabled = false;
      spinner.hidden = true;
      label.textContent = 'Запустить тесты Zapret';
    }
  };

  $id('blockcheckBtn').onclick = openBlockcheckModal;
  $id('blockcheckCancel').onclick = closeBlockcheckModal;
  $id('blockcheckClose').onclick = closeBlockcheckModal;
  $id('blockcheckStart').onclick = runBlockcheck;
  $id('blockcheckModal').addEventListener('click', (event) => {
    if (event.target.id === 'blockcheckModal' && $id('blockcheckProgress').hidden) {
      closeBlockcheckModal();
    }
  });


  document.querySelectorAll('#workspace-zapret .tab').forEach(tab => {
    tab.onclick = () => {
      document.querySelectorAll('#workspace-zapret .tab').forEach(t => {
        t.classList.remove('active');
        t.setAttribute('aria-selected', 'false');
      });
      document.querySelectorAll('#workspace-zapret .tab-content').forEach(c => c.classList.remove('active'));
      tab.classList.add('active');
      tab.setAttribute('aria-selected', 'true');
      $id('tab-' + tab.dataset.tab).classList.add('active');
      if (tab.dataset.tab === 'lists') loadListsTab();
      if (tab.dataset.tab === 'trash') loadTrashTab();
      if (tab.dataset.tab === 'network') loadNetworkTab();
      if (tab.dataset.tab === 'hosts') loadHostsTab();
      if (tab.dataset.tab === 'tools') loadToolsTab();
      if (tab.dataset.tab === 'diagnostics') loadDiagnosticsTab();
    };
  });


  window.addEventListener('tauri://drag-drop', async (event) => {
    const paths = event.payload.paths;
    if (!paths || paths.length === 0) return;
    const txtPath = paths.find(p => p.toLowerCase().endsWith('.txt'));
    if (!txtPath) return;
    if (!state.activeVersion || !state.currentListFile) return showToast('Выберите файл в левой панели, куда добавить список.', 'info');

    try {
      const fileContent = await invoke('read_external_file', { path: txtPath });
      const textarea = $id('fileContent');
      let currentLines = textarea.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      const seen = new Set(currentLines.map(s => s.toLowerCase()));
      let added = 0;
      fileContent.split(/\r?\n/).forEach(line => {
        const trimmed = line.trim();
        if (trimmed && !seen.has(trimmed.toLowerCase())) {
          seen.add(trimmed.toLowerCase());
          currentLines.push(trimmed);
          added++;
        }
      });
      currentLines.sort();
      textarea.value = currentLines.join('\n') + '\n';
      updateFileStats();
      updateLineNumbers();
      logTo($id('fileLog'), `Из файла добавлено: ${added}`, 'ok');
    } catch(e) { showToast('Ошибка чтения: ' + e, 'error'); }
  });

  async function loadTrashTab() {
    if (!state.rootPath) return;
    const list = $id('trashList');
    list.innerHTML = '<div class="empty-state">Загрузка</div>';

    try {
      const files = await invoke('get_trash_files', { rootPath: state.rootPath });
      state.trashFiles = files;

      if (files.length === 0) {
        list.innerHTML = '<div class="empty-state">Корзина пуста</div>';
        return;
      }

      list.innerHTML = files.map(f => {
        const date = new Date(f.time * 1000).toLocaleString('ru-RU');
        return `
        <div class="version-card">
          <div class="head">
            <span class="name">${escapeHtml(f.original_name)}</span>
            <span class="trash-meta">${f.deleted_lines.length} строк · ${date}</span>
            <div class="actions">
              <button class="btn btn-secondary btn-sm" data-trash-toggle="${escapeHtml(f.id)}" type="button">
                <svg class="icon"><use href="#i-eye"></use></svg>
                Показать
              </button>
              <button class="btn btn-secondary btn-sm" data-trash-restore="${escapeHtml(f.id)}" type="button">
                <svg class="icon"><use href="#i-rotate"></use></svg>
                Восстановить
              </button>
            </div>
          </div>
          <div id="lines-${f.id}" class="trash-lines"><pre>${f.deleted_lines.map(l => escapeHtml(l)).join('\n')}</pre></div>
        </div>`;
      }).join('');
    } catch(e) { list.innerHTML = `<div class="empty-state error-text">Ошибка: ${escapeHtml(e)}</div>`; }
  }

  window.toggleTrashLines = (id) => {
    const el = $id(`lines-${id}`);
    if (el) el.classList.toggle('show');
  };

  // Обработчики корзины — через data-атрибуты, без inline onclick:
  // CSP без 'unsafe-inline' не должен разрешать код в разметке.
  $id('trashList').addEventListener('click', (event) => {
    const toggle = event.target.closest('[data-trash-toggle]');
    if (toggle) {
      window.toggleTrashLines(toggle.dataset.trashToggle);
      return;
    }
    const restore = event.target.closest('[data-trash-restore]');
    if (restore) window.restoreTrash(restore.dataset.trashRestore);
  });



  window.restoreTrash = async (trashId) => {
    if (!state.activeVersion) return showToast('Сначала выберите активную версию.', 'info');
    const file = state.trashFiles.find(x => x.id === trashId);
    if (!file) return;

    const isConfirmed = await showConfirm(`Восстановить ${file.deleted_lines.length} строк из "${file.original_name}"?`);
    if (!isConfirmed) return;

    try {
      const msg = await invoke('restore_trash_file', {
        rootPath: state.rootPath,
        versionPath: state.activeVersion.path,
        trashId: file.id,
        originalName: file.original_name,
        deletedLines: file.deleted_lines
      });

      logTo($id('trashLog'), msg, 'ok');
      loadTrashTab();

      if (state.currentListFile === file.original_name) {
        selectListFile(file.original_name);
      }
    } catch(e) { logTo($id('trashLog'), 'Ошибка восстановления: ' + e, 'err'); }
  };

  const emptyTrashBtn = $id('emptyTrashBtn');
  if (emptyTrashBtn) {
    emptyTrashBtn.onclick = async (e) => {
      e.preventDefault();
      e.stopPropagation();

      if (!state.rootPath) return;

      const isConfirmed = await showConfirm('Удалить все файлы из корзины? Это действие нельзя отменить.');
      if (!isConfirmed) return;

      try {
        await invoke('empty_trash', { rootPath: state.rootPath });
        loadTrashTab();
        logTo($id('trashLog'), 'Корзина очищена', 'warn');
      } catch(e) {
        showToast('Ошибка при очистке: ' + e, 'error');
      }
    };
  }

})();
