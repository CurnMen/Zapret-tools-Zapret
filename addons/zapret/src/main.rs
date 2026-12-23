#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

//! Точка входа бэкенда аддона «Zapret».
//!
//! Режимы:
//! - `cli <команда>` — прежняя консоль для агентов;
//! - `--blockcheck-worker <job> <result>` — привилегированный воркер blockcheck;
//! - по умолчанию — сервер запросов хаба (JSON-RPC по stdin/stdout).

use std::path::PathBuf;

fn data_dir_from_args(args: &[String]) -> PathBuf {
    let mut index = 1;
    while index < args.len() {
        if args[index] == "--data-dir" {
            if let Some(dir) = args.get(index + 1) {
                return PathBuf::from(dir);
            }
        }
        index += 1;
    }
    let base = std::env::var("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| std::env::temp_dir());
    base.join("com.zapret.tools").join("addons").join("zapret")
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.get(1).map(String::as_str) == Some("cli") {
        std::process::exit(zapret_addon_lib::cli::run(&args[2..]));
    }
    if args.get(1).map(String::as_str) == Some("--blockcheck-worker") {
        // Без обоих путей нельзя молча уходить в сервер: UAC-родитель ждёт
        // процесс и получил бы вечно висящее приложение вместо ошибки.
        match (args.get(2), args.get(3)) {
            (Some(job), Some(result)) => {
                zapret_addon_lib::run_blockcheck_worker(PathBuf::from(job), PathBuf::from(result));
                return;
            }
            _ => {
                eprintln!("--blockcheck-worker требует пути к заданию и результату");
                std::process::exit(2);
            }
        }
    }

    let data_dir = data_dir_from_args(&args);
    let app = tauri::AppHandle::new(data_dir);
    let runtime = match tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
    {
        Ok(runtime) => runtime,
        Err(err) => {
            eprintln!("zapret-addon: не удалось запустить runtime: {err}");
            std::process::exit(1);
        }
    };
    runtime.block_on(zapret_addon_lib::run_server(app));
}
