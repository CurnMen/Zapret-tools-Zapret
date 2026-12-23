//! Минимальная замена Tauri для бэкендов аддонов.
//!
//! Бэкенд аддона — отдельный exe без окна. Хаб запускает его и общается по
//! stdin/stdout строками JSON. Код команд аддонов остался прежним: атрибут
//! `#[tauri::command]` здесь пустой, `AppHandle` умеет отдавать папку данных и
//! писать события в stdout, а `State` хранит общее состояние процесса.

use serde::Serialize;
use serde_json::{json, Value};
use std::any::{Any, TypeId};
use std::collections::HashMap;
use std::future::Future;
use std::io::Write;
use std::marker::PhantomData;
use std::ops::Deref;
use std::path::PathBuf;
use std::pin::Pin;
use std::sync::{Arc, Mutex};
use std::task::{Context, Poll};

pub use addon_macros::command;

pub type Result<T> = std::result::Result<T, String>;

/// Пишет одну строку JSON в stdout процесса аддона.
///
/// Вызывается и из событий (фоновые потоки), и из ответов RPC, поэтому
/// блокировка общая: строки не перемешиваются.
pub fn write_message(value: &Value) {
    static OUT_LOCK: Mutex<()> = Mutex::new(());
    let _guard = OUT_LOCK.lock().unwrap_or_else(|err| err.into_inner());
    let mut out = std::io::stdout().lock();
    let _ = writeln!(out, "{value}");
    let _ = out.flush();
}

/// Папка данных аддона (аналог `app.path()` Tauri).
#[derive(Clone)]
pub struct PathResolver {
    data_dir: PathBuf,
}

impl PathResolver {
    pub fn app_data_dir(&self) -> Result<PathBuf> {
        Ok(self.data_dir.clone())
    }

    pub fn app_config_dir(&self) -> Result<PathBuf> {
        Ok(self.data_dir.clone())
    }

    pub fn app_local_data_dir(&self) -> Result<PathBuf> {
        Ok(self.data_dir.clone())
    }

    pub fn app_cache_dir(&self) -> Result<PathBuf> {
        Ok(self.data_dir.clone())
    }

    pub fn app_log_dir(&self) -> Result<PathBuf> {
        Ok(self.data_dir.clone())
    }

    pub fn resource_dir(&self) -> Result<PathBuf> {
        Ok(self.data_dir.clone())
    }
}

struct HostContext {
    paths: PathResolver,
    states: Mutex<HashMap<TypeId, Box<dyn Any + Send + Sync>>>,
}

/// Аналог `tauri::AppHandle`: папка данных, общее состояние и события в хаб.
#[derive(Clone)]
pub struct AppHandle {
    inner: Arc<HostContext>,
}

impl AppHandle {
    pub fn new(data_dir: PathBuf) -> Self {
        Self {
            inner: Arc::new(HostContext {
                paths: PathResolver { data_dir },
                states: Mutex::new(HashMap::new()),
            }),
        }
    }

    pub fn path(&self) -> PathResolver {
        self.inner.paths.clone()
    }

    /// Регистрирует общее состояние процесса (как `app.manage` в Tauri).
    pub fn manage<T: Send + Sync + 'static>(&self, state: T) {
        let mut states = self
            .inner
            .states
            .lock()
            .unwrap_or_else(|err| err.into_inner());
        states.insert(TypeId::of::<T>(), Box::new(Arc::new(state)));
    }

    /// Возвращает зарегистрированное состояние.
    pub fn state<T: Send + Sync + 'static>(&self) -> State<'_, T> {
        let states = self
            .inner
            .states
            .lock()
            .unwrap_or_else(|err| err.into_inner());
        let value = states
            .get(&TypeId::of::<T>())
            .and_then(|boxed| boxed.downcast_ref::<Arc<T>>())
            .cloned();
        match value {
            Some(value) => State {
                value,
                _marker: PhantomData,
            },
            None => panic!(
                "состояние {} не зарегистрировано",
                std::any::type_name::<T>()
            ),
        }
    }

    pub fn restart(&self) {
        std::process::exit(0);
    }
}

/// Аналог `tauri::State`: разделяемая ссылка на состояние процесса.
pub struct State<'r, T: Send + Sync + 'static> {
    value: Arc<T>,
    _marker: PhantomData<&'r T>,
}

impl<'r, T: Send + Sync + 'static> Deref for State<'r, T> {
    type Target = T;

    fn deref(&self) -> &T {
        &self.value
    }
}

/// Аналог `tauri::Emitter`: события уходят в хаб строками JSON.
pub trait Emitter {
    fn emit<S: Serialize + Clone>(&self, event: &str, payload: S) -> Result<()>;
}

impl Emitter for AppHandle {
    fn emit<S: Serialize + Clone>(&self, event: &str, payload: S) -> Result<()> {
        let payload = serde_json::to_value(payload).map_err(|err| err.to_string())?;
        write_message(&json!({ "event": event, "payload": payload }));
        Ok(())
    }
}

/// Будущее ответа RPC: удобно для диспетчера, собранного из команд.
pub type BoxFuture = Pin<Box<dyn Future<Output = Result<Value>> + Send>>;

/// Цикл запросов от хаба: строка `{"id":..,"method":..,"params":..}` на входе,
/// строка `{"id":..,"ok":..,"result"/"error":..}` на выходе.
///
/// Запросы выполняются параллельно: долгий blockcheck или скачивание не
/// блокируют остальные команды аддона.
pub async fn serve(app: AppHandle, handler: fn(AppHandle, String, Value) -> BoxFuture) {
    use tokio::io::{AsyncBufReadExt, BufReader};

    let mut lines = BufReader::new(tokio::io::stdin()).lines();
    loop {
        match lines.next_line().await {
            Ok(Some(line)) => {
                let line = line.trim().to_string();
                if line.is_empty() {
                    continue;
                }
                let Ok(request) = serde_json::from_str::<Value>(&line) else {
                    continue;
                };
                let id = request.get("id").cloned().unwrap_or(Value::Null);
                let method = request
                    .get("method")
                    .and_then(|value| value.as_str())
                    .unwrap_or_default()
                    .to_string();
                let params = request
                    .get("params")
                    .cloned()
                    .unwrap_or_else(|| Value::Object(Default::default()));
                let app = app.clone();
                tokio::spawn(async move {
                    let response = match handler(app, method, params).await {
                        Ok(result) => json!({ "id": id, "ok": true, "result": result }),
                        Err(error) => json!({ "id": id, "ok": false, "error": error }),
                    };
                    write_message(&response);
                });
            }
            Ok(None) => break,
            Err(_) => break,
        }
    }
}

/// Ожидание готовности: используется в тестах и редких заглушках.
pub fn ready() -> Ready {
    Ready
}

/// Тривиальное готовое будущее (аналог `std::future::ready`).
pub struct Ready;

impl Future for Ready {
    type Output = ();

    fn poll(self: Pin<&mut Self>, _cx: &mut Context<'_>) -> Poll<()> {
        Poll::Ready(())
    }
}
