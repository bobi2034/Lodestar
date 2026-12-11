use tauri_plugin_log::{RotationStrategy, Target, TargetKind};
use tauri_plugin_sql::{Migration, MigrationKind};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migrations =
        vec![Migration {
        version: 1,
        description: "create_history_records",
        sql: "CREATE TABLE IF NOT EXISTS history_records (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            image_base64 TEXT NOT NULL,
            analysis_result TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );",
        kind: MigrationKind::Up,
    }, Migration {
        version: 2,
        description: "add_conversation_messages",
        sql: "ALTER TABLE history_records ADD COLUMN messages_json TEXT NOT NULL DEFAULT '[]';",
        kind: MigrationKind::Up,
    }, Migration {
        version: 3,
        description: "create_mistake_records",
        sql: "CREATE TABLE IF NOT EXISTS mistake_records (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            language TEXT NOT NULL,
            error_concept TEXT NOT NULL,
            solution TEXT NOT NULL,
            created_at TEXT NOT NULL
        );",
        kind: MigrationKind::Up,
    }];

    let app = tauri::Builder::default()
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                .targets([
                    Target::new(TargetKind::Stdout),
                    Target::new(TargetKind::LogDir {
                        file_name: Some("Lodestar".into()),
                    }),
                ])
                .max_file_size(2_000_000)
                .rotation_strategy(RotationStrategy::KeepSome(3))
                .build(),
        )
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            #[cfg(desktop)] {
                app.handle().plugin(tauri_plugin_updater::Builder::new().build())?;
            }
            let previous_hook = std::panic::take_hook();
            std::panic::set_hook(Box::new(move |info| {
                log::error!(target: "panic", "{info}");
                log::logger().flush();
                previous_hook(info);
            }));
            log::info!("Lodestar {} started", env!("CARGO_PKG_VERSION"));
            Ok(())
        })
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:history.db", migrations)
                .build(),
        )
        .build(tauri::generate_context!())
        .expect("error while building Lodestar");
    app.run(|_, event| {
        if matches!(event, tauri::RunEvent::Exit) {
            log::info!("Lodestar exited");
            log::logger().flush();
        }
    });
}
