//! Макрос `#[tauri::command]` для бэкендов аддонов.
//!
//! Аддоны не зависят от Tauri: тот же код команд компилируется в отдельный exe,
//! а макрос оставлен пустым, чтобы разметка функций не менялась.

use proc_macro::TokenStream;

/// Ничего не делает: возвращает функцию как есть.
#[proc_macro_attribute]
pub fn command(_attr: TokenStream, item: TokenStream) -> TokenStream {
    item
}
