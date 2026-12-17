mod db;
mod git;
mod routes;

use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;

use axum::Router;
use tower_http::cors::CorsLayer;
use tower_http::services::{ServeDir, ServeFile};

/// Shared application state handed to every request.
pub struct AppState {
    pub db: db::Db,
    /// Repository root (the folder containing `backend/`, `frontend/`, `data/`).
    pub repo_root: PathBuf,
    /// Folder with the built frontend that is served as static files.
    pub web_root: PathBuf,
}

/// Walks up from the executable (and the current dir) looking for the
/// `Cargo.toml` of this crate, so `data/` and `frontend/dist` resolve
/// correctly no matter where the server is started from.
fn repo_root() -> PathBuf {
    let starts: Vec<PathBuf> = std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(|p| p.to_path_buf()))
        .into_iter()
        .chain(std::env::current_dir().ok())
        .collect();

    for start in starts {
        let mut dir = Some(start);
        while let Some(d) = dir {
            let manifest = d.join("Cargo.toml");
            if let Ok(content) = std::fs::read_to_string(&manifest) {
                if content.contains("name = \"sheppyi-backend\"") {
                    if let Some(root) = d.parent() {
                        return root.to_path_buf();
                    }
                }
            }
            dir = d.parent().map(|p| p.to_path_buf());
        }
    }

    std::env::current_dir().expect("current dir")
}

#[tokio::main]
async fn main() {
    let root = repo_root();

    let data_dir: PathBuf = std::env::var("SHEPPYI_DATA_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|_| root.join("data"));
    std::fs::create_dir_all(&data_dir).expect("create data dir");

    let database = db::Db::open(&data_dir.join("sheppyi.db")).expect("open database");
    let web_root = root.join("frontend").join("dist");

    let state = Arc::new(AppState {
        db: database,
        repo_root: root,
        web_root,
    });

    let web_root_label = state.web_root.display().to_string();

    let app = Router::new()
        .nest("/api", routes::api_router())
        .fallback_service(
            ServeDir::new(state.web_root.clone())
                .fallback(ServeFile::new(state.web_root.join("index.html"))),
        )
        .layer(CorsLayer::permissive())
        .with_state(state);

    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(8787);
    let addr = SocketAddr::from(([127, 0, 0, 1], port));

    let listener = tokio::net::TcpListener::bind(addr).await.expect("bind tcp listener");
    println!(
        "SheppyiGodot backend listening on http://{addr} (serving {web_root_label})"
    );
    axum::serve(listener, app).await.expect("serve");
}
