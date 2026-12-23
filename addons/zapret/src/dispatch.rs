//! Сгенерировано scripts/gen_dispatcher.py. Не править вручную.

#[allow(unused_imports)]
use super::*;
use serde_json::Value;
use tauri::AppHandle;

fn param(params: &Value, snake: &str, camel: &str) -> Result<Value, String> {
    let map = params
        .as_object()
        .ok_or_else(|| "Параметры команды должны быть объектом".to_string())?;
    map.get(snake)
        .or_else(|| map.get(camel))
        .cloned()
        .ok_or_else(|| format!("Не передан параметр «{snake}»"))
}

/// Выполняет команду аддона по имени.
pub async fn dispatch(app: AppHandle, method: &str, params: Value) -> Result<Value, String> {
    match method {
        "auto_update_hosts" => match crate::hosts::auto_update_hosts().await {
            Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
            Err(err) => Err(err.to_string()),
        },
        "check_dead_domains" => {
            match crate::check_dead_domains(
                serde_json::from_value::<String>(param(&params, "content", "content")?)
                    .map_err(|err| format!("Параметр «content»: {err}"))?,
            )
            .await
            {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "check_zapret_version" => {
            match crate::check_zapret_version(
                serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                    .map_err(|err| format!("Параметр «version_path»: {err}"))?,
            )
            .await
            {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "clean_and_validate" => {
            match crate::versions::clean_and_validate(
                serde_json::from_value::<String>(param(&params, "content", "content")?)
                    .map_err(|err| format!("Параметр «content»: {err}"))?,
                serde_json::from_value::<bool>(param(&params, "is_ip_list", "isIpList")?)
                    .map_err(|err| format!("Параметр «is_ip_list»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "consolidate_subdomains" => {
            match crate::versions::consolidate_subdomains(
                serde_json::from_value::<String>(param(&params, "content", "content")?)
                    .map_err(|err| format!("Параметр «content»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "delete_version" => {
            match crate::delete_version(
                serde_json::from_value::<String>(param(&params, "root_path", "rootPath")?)
                    .map_err(|err| format!("Параметр «root_path»: {err}"))?,
                serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                    .map_err(|err| format!("Параметр «version_path»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "download_zapret" => {
            match crate::download_zapret(
                serde_json::from_value::<String>(param(&params, "root_path", "rootPath")?)
                    .map_err(|err| format!("Параметр «root_path»: {err}"))?,
                serde_json::from_value::<String>(param(&params, "active_name", "activeName")?)
                    .map_err(|err| format!("Параметр «active_name»: {err}"))?,
                serde_json::from_value::<String>(param(&params, "new_version", "newVersion")?)
                    .map_err(|err| format!("Параметр «new_version»: {err}"))?,
            )
            .await
            {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "empty_trash" => {
            match crate::empty_trash(
                serde_json::from_value::<String>(param(&params, "root_path", "rootPath")?)
                    .map_err(|err| format!("Параметр «root_path»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "find_running_winws" => {
            serde_json::to_value(crate::find_running_winws().await).map_err(|err| err.to_string())
        }
        "find_tool_processes" => serde_json::to_value(
            crate::find_tool_processes(
                serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                    .map_err(|err| format!("Параметр «version_path»: {err}"))?,
            )
            .await,
        )
        .map_err(|err| err.to_string()),
        "get_config" => match crate::get_config(app.clone()) {
            Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
            Err(err) => Err(err.to_string()),
        },
        "get_dns_state" => {
            match crate::network::get_dns_state(
                serde_json::from_value::<String>(param(
                    &params,
                    "interface_name",
                    "interfaceName",
                )?)
                .map_err(|err| format!("Параметр «interface_name»: {err}"))?,
            )
            .await
            {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "get_game_filter_config" => serde_json::to_value(crate::get_game_filter_config(
            serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                .map_err(|err| format!("Параметр «version_path»: {err}"))?,
        ))
        .map_err(|err| err.to_string()),
        "get_game_filter_status" => serde_json::to_value(crate::get_game_filter_status(
            serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                .map_err(|err| format!("Параметр «version_path»: {err}"))?,
        ))
        .map_err(|err| err.to_string()),
        "get_installed_strategy" => match crate::get_installed_strategy().await {
            Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
            Err(err) => Err(err.to_string()),
        },
        "get_ipset_state" => serde_json::to_value(crate::get_ipset_state(
            serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                .map_err(|err| format!("Параметр «version_path»: {err}"))?,
        ))
        .map_err(|err| err.to_string()),
        "get_log_tail" => {
            match crate::logs::get_log_tail(
                serde_json::from_value::<usize>(param(&params, "lines", "lines")?)
                    .map_err(|err| format!("Параметр «lines»: {err}"))?,
            )
            .await
            {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "get_quic_block_state" => {
            serde_json::to_value(crate::network::get_quic_block_state().await)
                .map_err(|err| err.to_string())
        }
        "get_tgws_config" => match crate::get_tgws_config() {
            Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
            Err(err) => Err(err.to_string()),
        },
        "get_trash_files" => {
            match crate::get_trash_files(
                serde_json::from_value::<String>(param(&params, "root_path", "rootPath")?)
                    .map_err(|err| format!("Параметр «root_path»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "get_youtube_ws_mode" => serde_json::to_value(crate::get_youtube_ws_mode(
            serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                .map_err(|err| format!("Параметр «version_path»: {err}"))?,
        ))
        .map_err(|err| err.to_string()),
        "get_zapret_update_check_status" => {
            serde_json::to_value(crate::get_zapret_update_check_status(
                serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                    .map_err(|err| format!("Параметр «version_path»: {err}"))?,
            ))
            .map_err(|err| err.to_string())
        }
        "install_strategy" => {
            match crate::install_strategy(
                serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                    .map_err(|err| format!("Параметр «version_path»: {err}"))?,
                serde_json::from_value::<String>(param(&params, "strategy_name", "strategyName")?)
                    .map_err(|err| format!("Параметр «strategy_name»: {err}"))?,
            )
            .await
            {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "list_network_interfaces" => {
            serde_json::to_value(crate::network::list_network_interfaces().await)
                .map_err(|err| err.to_string())
        }
        "list_strategies" => {
            match crate::list_strategies(
                serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                    .map_err(|err| format!("Параметр «version_path»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "list_tools" => serde_json::to_value(crate::list_tools(
            serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                .map_err(|err| format!("Параметр «version_path»: {err}"))?,
        ))
        .map_err(|err| err.to_string()),
        "manage_service" => {
            match crate::manage_service(
                serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                    .map_err(|err| format!("Параметр «version_path»: {err}"))?,
                serde_json::from_value::<String>(param(&params, "action", "action")?)
                    .map_err(|err| format!("Параметр «action»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "merge_folders" => {
            match crate::merge_folders(
                serde_json::from_value::<String>(param(&params, "src", "src")?)
                    .map_err(|err| format!("Параметр «src»: {err}"))?,
                serde_json::from_value::<String>(param(&params, "dst", "dst")?)
                    .map_err(|err| format!("Параметр «dst»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "open_folder" => {
            match crate::open_folder(
                serde_json::from_value::<String>(param(&params, "path", "path")?)
                    .map_err(|err| format!("Параметр «path»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "open_switcher_log" => match crate::logs::open_switcher_log() {
            Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
            Err(err) => Err(err.to_string()),
        },
        "read_external_file" => {
            match crate::read_external_file(
                serde_json::from_value::<String>(param(&params, "path", "path")?)
                    .map_err(|err| format!("Параметр «path»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "read_hosts" => match crate::hosts::read_hosts() {
            Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
            Err(err) => Err(err.to_string()),
        },
        "read_list_file" => {
            match crate::versions::read_list_file(
                serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                    .map_err(|err| format!("Параметр «version_path»: {err}"))?,
                serde_json::from_value::<String>(param(&params, "file_name", "fileName")?)
                    .map_err(|err| format!("Параметр «file_name»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "read_list_files" => {
            match crate::versions::read_list_files(
                serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                    .map_err(|err| format!("Параметр «version_path»: {err}"))?,
            )
            .await
            {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "reinstall_service" => {
            match crate::reinstall_service(
                serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                    .map_err(|err| format!("Параметр «version_path»: {err}"))?,
                serde_json::from_value::<String>(param(&params, "strategy_name", "strategyName")?)
                    .map_err(|err| format!("Параметр «strategy_name»: {err}"))?,
            )
            .await
            {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "reset_dns" => {
            match crate::network::reset_dns(
                serde_json::from_value::<String>(param(
                    &params,
                    "interface_name",
                    "interfaceName",
                )?)
                .map_err(|err| format!("Параметр «interface_name»: {err}"))?,
            )
            .await
            {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "restart_tgws" => {
            match crate::restart_tgws(
                serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                    .map_err(|err| format!("Параметр «version_path»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "restore_trash_file" => {
            match crate::restore_trash_file(
                serde_json::from_value::<String>(param(&params, "root_path", "rootPath")?)
                    .map_err(|err| format!("Параметр «root_path»: {err}"))?,
                serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                    .map_err(|err| format!("Параметр «version_path»: {err}"))?,
                serde_json::from_value::<String>(param(&params, "trash_id", "trashId")?)
                    .map_err(|err| format!("Параметр «trash_id»: {err}"))?,
                serde_json::from_value::<String>(param(&params, "original_name", "originalName")?)
                    .map_err(|err| format!("Параметр «original_name»: {err}"))?,
                serde_json::from_value::<Vec<String>>(param(
                    &params,
                    "deleted_lines",
                    "deletedLines",
                )?)
                .map_err(|err| format!("Параметр «deleted_lines»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "run_as_admin" => {
            match crate::run_as_admin(
                serde_json::from_value::<String>(param(&params, "bat_path", "batPath")?)
                    .map_err(|err| format!("Параметр «bat_path»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "run_blockcheck" => {
            match crate::blockcheck::run_blockcheck(
                serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                    .map_err(|err| format!("Параметр «version_path»: {err}"))?,
                serde_json::from_value::<Vec<String>>(param(&params, "domains", "domains")?)
                    .map_err(|err| format!("Параметр «domains»: {err}"))?,
            )
            .await
            {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "run_zapret_tests" => {
            match crate::run_zapret_tests(
                serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                    .map_err(|err| format!("Параметр «version_path»: {err}"))?,
            )
            .await
            {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "save_blockcheck_strategy" => {
            match crate::blockcheck::save_blockcheck_strategy(
                serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                    .map_err(|err| format!("Параметр «version_path»: {err}"))?,
                serde_json::from_value::<String>(param(&params, "name", "name")?)
                    .map_err(|err| format!("Параметр «name»: {err}"))?,
                serde_json::from_value::<String>(param(&params, "command", "command")?)
                    .map_err(|err| format!("Параметр «command»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "save_config" => {
            match crate::save_config(
                app.clone(),
                serde_json::from_value::<Config>(param(&params, "config", "config")?)
                    .map_err(|err| format!("Параметр «config»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "save_tgws_config" => {
            match crate::save_tgws_config(
                serde_json::from_value::<TgwsConfig>(param(&params, "config", "config")?)
                    .map_err(|err| format!("Параметр «config»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "scan_versions" => {
            match crate::versions::scan_versions(
                serde_json::from_value::<String>(param(&params, "base_path", "basePath")?)
                    .map_err(|err| format!("Параметр «base_path»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "set_dns" => {
            match crate::network::set_dns(
                serde_json::from_value::<String>(param(
                    &params,
                    "interface_name",
                    "interfaceName",
                )?)
                .map_err(|err| format!("Параметр «interface_name»: {err}"))?,
                serde_json::from_value::<String>(param(&params, "dns1", "dns1")?)
                    .map_err(|err| format!("Параметр «dns1»: {err}"))?,
                serde_json::from_value::<Option<String>>(param(&params, "dns2", "dns2")?)
                    .map_err(|err| format!("Параметр «dns2»: {err}"))?,
                serde_json::from_value::<bool>(param(&params, "doh", "doh")?)
                    .map_err(|err| format!("Параметр «doh»: {err}"))?,
            )
            .await
            {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "set_ipset_state" => {
            match crate::set_ipset_state(
                serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                    .map_err(|err| format!("Параметр «version_path»: {err}"))?,
                serde_json::from_value::<String>(param(&params, "state", "state")?)
                    .map_err(|err| format!("Параметр «state»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "set_youtube_ws_mode" => {
            match crate::set_youtube_ws_mode(
                serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                    .map_err(|err| format!("Параметр «version_path»: {err}"))?,
                serde_json::from_value::<String>(param(&params, "mode", "mode")?)
                    .map_err(|err| format!("Параметр «mode»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "smart_parse_domains" => {
            match crate::versions::smart_parse_domains(
                serde_json::from_value::<String>(param(&params, "input", "input")?)
                    .map_err(|err| format!("Параметр «input»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "start_tool" => {
            match crate::start_tool(
                serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                    .map_err(|err| format!("Параметр «version_path»: {err}"))?,
                serde_json::from_value::<String>(param(&params, "exe_name", "exeName")?)
                    .map_err(|err| format!("Параметр «exe_name»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "stop_tool" => {
            match crate::stop_tool(
                serde_json::from_value::<u32>(param(&params, "pid", "pid")?)
                    .map_err(|err| format!("Параметр «pid»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "sync_github" => {
            match crate::sync_github(
                serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                    .map_err(|err| format!("Параметр «version_path»: {err}"))?,
                serde_json::from_value::<String>(param(&params, "file_name", "fileName")?)
                    .map_err(|err| format!("Параметр «file_name»: {err}"))?,
                serde_json::from_value::<String>(param(&params, "url", "url")?)
                    .map_err(|err| format!("Параметр «url»: {err}"))?,
            )
            .await
            {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "toggle_game_filter" => {
            match crate::toggle_game_filter(
                serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                    .map_err(|err| format!("Параметр «version_path»: {err}"))?,
                serde_json::from_value::<bool>(param(&params, "enabled", "enabled")?)
                    .map_err(|err| format!("Параметр «enabled»: {err}"))?,
                serde_json::from_value::<Option<String>>(param(&params, "mode", "mode")?)
                    .map_err(|err| format!("Параметр «mode»: {err}"))?,
                serde_json::from_value::<Option<String>>(param(&params, "tcp_range", "tcpRange")?)
                    .map_err(|err| format!("Параметр «tcp_range»: {err}"))?,
                serde_json::from_value::<Option<String>>(param(&params, "udp_range", "udpRange")?)
                    .map_err(|err| format!("Параметр «udp_range»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "toggle_quic_block" => {
            match crate::network::toggle_quic_block(
                serde_json::from_value::<bool>(param(&params, "enable", "enable")?)
                    .map_err(|err| format!("Параметр «enable»: {err}"))?,
            )
            .await
            {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "toggle_zapret_update_check" => {
            match crate::toggle_zapret_update_check(
                serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                    .map_err(|err| format!("Параметр «version_path»: {err}"))?,
                serde_json::from_value::<bool>(param(&params, "enabled", "enabled")?)
                    .map_err(|err| format!("Параметр «enabled»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "update_hosts" => {
            match crate::hosts::update_hosts(
                serde_json::from_value::<Vec<String>>(param(&params, "entries", "entries")?)
                    .map_err(|err| format!("Параметр «entries»: {err}"))?,
            )
            .await
            {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "validate_list" => {
            match crate::versions::validate_list(
                serde_json::from_value::<String>(param(&params, "content", "content")?)
                    .map_err(|err| format!("Параметр «content»: {err}"))?,
                serde_json::from_value::<bool>(param(&params, "is_ip_list", "isIpList")?)
                    .map_err(|err| format!("Параметр «is_ip_list»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        "write_list_file" => {
            match crate::versions::write_list_file(
                serde_json::from_value::<String>(param(&params, "root_path", "rootPath")?)
                    .map_err(|err| format!("Параметр «root_path»: {err}"))?,
                serde_json::from_value::<String>(param(&params, "version_path", "versionPath")?)
                    .map_err(|err| format!("Параметр «version_path»: {err}"))?,
                serde_json::from_value::<String>(param(&params, "file_name", "fileName")?)
                    .map_err(|err| format!("Параметр «file_name»: {err}"))?,
                serde_json::from_value::<String>(param(&params, "content", "content")?)
                    .map_err(|err| format!("Параметр «content»: {err}"))?,
            ) {
                Ok(value) => serde_json::to_value(value).map_err(|err| err.to_string()),
                Err(err) => Err(err.to_string()),
            }
        }
        _ => Err(format!("Неизвестная команда аддона: {method}")),
    }
}

/// Будущее ответа для цикла запросов хаба.
pub fn dispatch_boxed(app: AppHandle, method: String, params: Value) -> tauri::BoxFuture {
    Box::pin(async move { dispatch(app, &method, params).await })
}
