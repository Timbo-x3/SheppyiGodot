//! HTTP API for the SheppyiGodot hub.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use axum::extract::{Path as AxPath, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};

use crate::db::KEY_PROJECT_FOLDER;
use crate::git::{self, GitInfo};
use crate::AppState;

pub type ApiResult<T> = Result<Json<T>, ApiError>;

#[derive(Serialize)]
pub struct ApiError {
    pub error: String,
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (StatusCode::BAD_REQUEST, Json(self)).into_response()
    }
}

#[derive(Serialize)]
pub struct SettingsOut {
    pub project_folder: Option<String>,
    pub project_folder_exists: bool,
}

#[derive(Deserialize)]
pub struct SettingsIn {
    pub project_folder: String,
}

#[derive(Serialize)]
pub struct ProjectInfo {
    pub name: String,
    pub path: String,
    pub is_godot_project: bool,
    pub godot_version: Option<String>,
}

#[derive(Serialize)]
pub struct ProjectsOut {
    pub folder: Option<String>,
    pub folder_exists: bool,
    pub projects: Vec<ProjectInfo>,
}

#[derive(Deserialize)]
pub struct RemoteIn {
    pub url: String,
}

#[derive(Serialize)]
pub struct PushOut {
    pub git: GitInfo,
    pub message: String,
}

pub fn api_router() -> Router<Arc<AppState>> {
    Router::new()
        .route("/health", get(health))
        .route("/settings", get(get_settings).put(put_settings))
        .route("/projects", get(list_projects))
        .route("/projects/{name}/git", get(get_git_info))
        .route("/projects/{name}/git/init", post(post_init_git))
        .route("/projects/{name}/git/remote", post(post_set_remote))
        .route("/projects/{name}/git/push", post(post_push_git))
}

async fn health() -> Json<serde_json::Value> {
    Json(serde_json::json!({ "ok": true }))
}

fn home_dir() -> Option<PathBuf> {
    std::env::var("USERPROFILE")
        .or_else(|_| std::env::var("HOME"))
        .ok()
        .map(PathBuf::from)
}

fn current_folder(state: &AppState) -> Option<PathBuf> {
    state
        .db
        .get(KEY_PROJECT_FOLDER)
        .map(|s| strip_verbatim(PathBuf::from(&s)))
}

/// `Path::canonicalize` yields `\\?\`-prefixed paths on Windows; the
/// verbatim form is valid but ugly in the UI and the database.
fn strip_verbatim(p: PathBuf) -> PathBuf {
    let s = p.to_string_lossy().into_owned();
    if let Some(rest) = s.strip_prefix(r"\\?\") {
        if !rest.starts_with(r"UNC\") {
            return PathBuf::from(rest);
        }
    }
    p
}

/// Sensible first-run defaults, in order: `<parent>/Projects` and
/// `<parent>/Godot/Projects` relative to this repo.
fn default_folder(state: &AppState) -> Option<PathBuf> {
    let parent = state.repo_root.parent()?;
    [parent.join("Projects"), parent.join("Godot").join("Projects")]
        .into_iter()
        .find(|p| p.is_dir())
}

async fn get_settings(State(state): State<Arc<AppState>>) -> ApiResult<SettingsOut> {
    let mut folder = current_folder(&state);
    if folder.is_none() {
        if let Some(def) = default_folder(&state) {
            if def.is_dir() {
                let _ = state.db.set(KEY_PROJECT_FOLDER, &def.to_string_lossy());
                folder = Some(def);
            }
        }
    }
    let exists = folder.as_ref().map(|f| f.is_dir()).unwrap_or(false);
    Ok(Json(SettingsOut {
        project_folder: folder.map(|f| f.to_string_lossy().into_owned()),
        project_folder_exists: exists,
    }))
}

async fn put_settings(
    State(state): State<Arc<AppState>>,
    Json(body): Json<SettingsIn>,
) -> ApiResult<SettingsOut> {
    let raw = body.project_folder.trim();
    if raw.is_empty() {
        return Err(ApiError {
            error: "Project folder must not be empty.".into(),
        });
    }

    let expanded = if raw.starts_with('~') {
        match home_dir() {
            Some(home) => {
                let rest = raw.trim_start_matches('~').trim_start_matches(['/', '\\']);
                if rest.is_empty() {
                    home
                } else {
                    home.join(rest)
                }
            }
            None => PathBuf::from(raw),
        }
    } else {
        PathBuf::from(raw)
    };

    let canon = strip_verbatim(expanded.canonicalize().unwrap_or(expanded));
    if !canon.is_dir() {
        return Err(ApiError {
            error: format!("Not a directory: {}", canon.display()),
        });
    }

    state
        .db
        .set(KEY_PROJECT_FOLDER, &canon.to_string_lossy())
        .map_err(|e| ApiError { error: e.to_string() })?;

    Ok(Json(SettingsOut {
        project_folder: Some(canon.to_string_lossy().into_owned()),
        project_folder_exists: true,
    }))
}

/// Best-effort Godot version from `config/features=` in project.godot.
fn read_godot_version(file: &Path) -> Option<String> {
    let content = std::fs::read_to_string(file).ok()?;
    let features = content
        .lines()
        .find_map(|line| line.strip_prefix("config/features="))?;

    // Collect quoted tokens, then the numeric runs inside them.
    let mut quoted = String::new();
    let mut in_quote = false;
    for ch in features.chars() {
        if ch == '"' {
            in_quote = !in_quote;
        } else if in_quote {
            quoted.push(ch);
        }
    }

    let mut runs: Vec<String> = Vec::new();
    let mut cur = String::new();
    for ch in quoted.chars() {
        if ch.is_ascii_digit() || ch == '.' {
            cur.push(ch);
        } else if !cur.is_empty() {
            runs.push(cur.clone());
            cur.clear();
        }
    }
    if !cur.is_empty() {
        runs.push(cur);
    }
    if runs.is_empty() {
        return None;
    }
    Some(
        runs.iter()
            .map(|r| r.trim_matches('.').to_string())
            .collect::<Vec<_>>()
            .join("."),
    )
}

async fn list_projects(State(state): State<Arc<AppState>>) -> ApiResult<ProjectsOut> {
    let Some(folder) = current_folder(&state) else {
        return Ok(Json(ProjectsOut {
            folder: None,
            folder_exists: false,
            projects: Vec::new(),
        }));
    };

    let folder_exists = folder.is_dir();
    let mut projects = Vec::new();
    if folder_exists {
        if let Ok(rd) = std::fs::read_dir(&folder) {
            for entry in rd.flatten() {
                let name = entry.file_name().to_string_lossy().into_owned();
                if name.starts_with('.') {
                    continue;
                }
                let is_dir = entry.file_type().map(|t| t.is_dir()).unwrap_or(false);
                if !is_dir {
                    continue;
                }
                let path = entry.path();
                let godot_file = path.join("project.godot");
                let is_godot = godot_file.is_file();
                let godot_version =
                    is_godot.then(|| read_godot_version(&godot_file)).flatten();
                projects.push(ProjectInfo {
                    name,
                    path: path.to_string_lossy().into_owned(),
                    is_godot_project: is_godot,
                    godot_version,
                });
            }
        }
    }
    projects.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));

    Ok(Json(ProjectsOut {
        folder: Some(folder.to_string_lossy().into_owned()),
        folder_exists,
        projects,
    }))
}

fn resolve_project(state: &AppState, name: &str) -> Result<PathBuf, ApiError> {
    let invalid = name.is_empty()
        || name.starts_with('.')
        || name.contains('/')
        || name.contains('\\');
    if invalid {
        return Err(ApiError {
            error: format!("Unknown project: {name}"),
        });
    }
    let folder = current_folder(state)
        .ok_or_else(|| ApiError {
            error: "No project folder configured yet.".into(),
        })?;
    let path = folder.join(name);
    if !path.is_dir() {
        return Err(ApiError {
            error: format!("Unknown project: {name}"),
        });
    }
    Ok(path)
}

async fn get_git_info(
    State(state): State<Arc<AppState>>,
    AxPath(name): AxPath<String>,
) -> ApiResult<GitInfo> {
    let path = resolve_project(&state, &name)?;
    Ok(Json(git::info(&path).await))
}

async fn post_init_git(
    State(state): State<Arc<AppState>>,
    AxPath(name): AxPath<String>,
) -> ApiResult<GitInfo> {
    let path = resolve_project(&state, &name)?;
    git::init(&path).await.map_err(|e| ApiError { error: e })?;
    Ok(Json(git::info(&path).await))
}

async fn post_set_remote(
    State(state): State<Arc<AppState>>,
    AxPath(name): AxPath<String>,
    Json(body): Json<RemoteIn>,
) -> ApiResult<GitInfo> {
    let path = resolve_project(&state, &name)?;
    let url = body.url.trim().to_string();
    if url.is_empty() {
        return Err(ApiError {
            error: "Remote URL must not be empty.".into(),
        });
    }
    git::set_remote(&path, &url).await.map_err(|e| ApiError { error: e })?;
    Ok(Json(git::info(&path).await))
}

async fn post_push_git(
    State(state): State<Arc<AppState>>,
    AxPath(name): AxPath<String>,
) -> ApiResult<PushOut> {
    let path = resolve_project(&state, &name)?;
    let (git_info, message) = git::push(&path).await.map_err(|e| ApiError { error: e })?;
    Ok(Json(PushOut {
        git: git_info,
        message,
    }))
}
