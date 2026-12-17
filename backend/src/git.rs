//! Git introspection for a project folder: repo link status, remotes,
//! ahead/behind, commit history and commit/push frequency stats.
//!
//! Everything is computed by shelling out to the system `git` binary,
//! so the app works with any repo the user already has on disk.

use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tokio::process::Command;

const COMMIT_FMT: &str = "--format=%H%x1f%h%x1f%an%x1f%aI%x1f%s";

#[derive(Serialize, Clone)]
pub struct RemoteInfo {
    pub name: String,
    pub url: String,
}

#[derive(Serialize, Clone)]
pub struct CommitInfo {
    pub hash: String,
    pub short_hash: String,
    pub author: String,
    pub date: String,
    pub message: String,
}

#[derive(Serialize, Clone)]
pub struct DayCount {
    pub date: String,
    pub count: u64,
}

#[derive(Serialize, Clone)]
pub struct GitInfo {
    pub is_repo: bool,
    pub branch: Option<String>,
    pub has_remote: bool,
    pub remotes: Vec<RemoteInfo>,
    pub upstream: Option<String>,
    pub ahead: Option<u64>,
    pub behind: Option<u64>,
    pub total_commits: Option<u64>,
    pub first_commit_date: Option<String>,
    pub last_commit: Option<CommitInfo>,
    pub recent_commits: Vec<CommitInfo>,
    pub commits_30d: Vec<DayCount>,
    pub commits_7d: u64,
    pub dirty_files: Option<u64>,
    pub push_count: Option<u64>,
    pub last_push: Option<String>,
}

fn empty() -> GitInfo {
    GitInfo {
        is_repo: false,
        branch: None,
        has_remote: false,
        remotes: Vec::new(),
        upstream: None,
        ahead: None,
        behind: None,
        total_commits: None,
        first_commit_date: None,
        last_commit: None,
        recent_commits: Vec::new(),
        commits_30d: Vec::new(),
        commits_7d: 0,
        dirty_files: None,
        push_count: None,
        last_push: None,
    }
}

/// Best-effort git call: `None` when git fails or is missing.
async fn try_git(project: &Path, args: &[&str]) -> Option<String> {
    let out = Command::new("git")
        .arg("-C")
        .arg(project)
        .args(args)
        .output()
        .await
        .ok()?;
    if !out.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

/// git call that reports stderr on failure (for mutations).
async fn run_git(project: &Path, args: &[&str]) -> Result<String, String> {
    let out = Command::new("git")
        .arg("-C")
        .arg(project)
        .args(args)
        .output()
        .await
        .map_err(|e| e.to_string())?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}

fn parse_commit(line: &str) -> Option<CommitInfo> {
    let fields: Vec<&str> = line.split('\u{1f}').collect();
    if fields.len() < 5 {
        return None;
    }
    Some(CommitInfo {
        hash: fields[0].to_string(),
        short_hash: fields[1].to_string(),
        author: fields[2].to_string(),
        date: fields[3].to_string(),
        message: fields[4..].join(" "),
    })
}

/// Days since the unix epoch for "now".
fn today_days() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| (d.as_secs() / 86400) as i64)
        .unwrap_or(0)
}

/// Howard Hinnant's `civil_from_days`: days-since-epoch -> (y, m, d).
fn civil_from_days(z_in: i64) -> (i64, i64, i64) {
    let z = z_in + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = z - era * 146097; // [0, 146096]
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365; // [0, 399]
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100); // [0, 365]
    let mp = (5 * doy + 2) / 153; // [0, 11]
    let d = doy - (153 * mp + 2) / 5 + 1; // [1, 31]
    let m = if mp < 10 { mp + 3 } else { mp - 9 }; // [1, 12]
    (if m <= 2 { y + 1 } else { y }, m, d)
}

fn fmt_date(days: i64) -> String {
    let (y, m, d) = civil_from_days(days);
    format!("{y:04}-{m:02}-{d:02}")
}

/// Full git status + stats for a project directory.
pub async fn info(project: &Path) -> GitInfo {
    let mut gi = empty();

    let inside = try_git(project, &["rev-parse", "--is-inside-work-tree"]).await;
    gi.is_repo = inside.as_deref() == Some("true");
    if !gi.is_repo {
        return gi;
    }

    gi.branch = try_git(project, &["symbolic-ref", "--short", "-q", "HEAD"])
        .await
        .filter(|s| !s.is_empty());

    if let Some(out) = try_git(project, &["remote", "-v"]).await {
        let mut seen = HashSet::new();
        for line in out.lines() {
            let mut parts = line.split('\t');
            let (Some(name), Some(url)) = (parts.next(), parts.next()) else {
                continue;
            };
            let url = url.split([' ', '\t']).next().unwrap_or(url).to_string();
            if seen.insert(name.to_string()) {
                gi.remotes.push(RemoteInfo {
                    name: name.to_string(),
                    url,
                });
            }
        }
    }
    gi.has_remote = !gi.remotes.is_empty();

    gi.upstream = try_git(project, &["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"])
        .await
        .filter(|s| !s.is_empty());

    if let Some(up) = gi.upstream.clone() {
        if let Some(counts) =
            try_git(project, &["rev-list", "--left-right", "--count", &format!("{up}...HEAD")]).await
        {
            let mut it = counts.split_whitespace();
            if let (Some(behind), Some(ahead)) = (it.next(), it.next()) {
                gi.behind = behind.parse().ok();
                gi.ahead = ahead.parse().ok();
            }
        }
    }

    gi.total_commits = match try_git(project, &["rev-list", "--count", "HEAD"]).await {
        Some(s) => s.trim().parse().ok(),
        // A fresh repo with no commits yet counts as zero.
        None => Some(0),
    };

    if let Some(hashes) = try_git(project, &["rev-list", "--max-parents=0", "HEAD"]).await {
        if let Some(root) = hashes.lines().next() {
            gi.first_commit_date =
                try_git(project, &["show", "-s", "--format=%ad", "--date=short", root]).await;
        }
    }

    if let Some(out) = try_git(project, &["log", "-1", COMMIT_FMT]).await {
        gi.last_commit = out.lines().next().and_then(parse_commit);
    }
    if let Some(out) = try_git(project, &["log", "-15", COMMIT_FMT]).await {
        gi.recent_commits = out.lines().filter_map(parse_commit).collect();
    }

    // Commit activity for the last 30 days (zero-filled series).
    let mut by_day: BTreeMap<String, u64> = BTreeMap::new();
    if let Some(out) =
        try_git(project, &["log", "--since=30.days", "--format=%ad", "--date=short"]).await
    {
        for line in out.lines() {
            *by_day.entry(line.trim().to_string()).or_default() += 1;
        }
    }
    let today = today_days();
    let mut series = Vec::with_capacity(30);
    for i in (0..30i64).rev() {
        let date = fmt_date(today - i);
        let count = *by_day.get(&date).unwrap_or(&0);
        series.push(DayCount { date, count });
    }
    gi.commits_7d = series[23..].iter().map(|d| d.count).sum();
    gi.commits_30d = series;

    if let Some(out) = try_git(project, &["status", "--porcelain"]).await {
        gi.dirty_files = Some(out.lines().filter(|l| !l.trim().is_empty()).count() as u64);
    }

    // Push statistics: the remote-tracking reflog records "update by push"
    // entries with a timestamp for every push.
    if let Some(git_dir) = try_git(project, &["rev-parse", "--git-dir"]).await {
        let git_dir = project.join(&git_dir);
        let refs_log = git_dir.join("logs").join("refs").join("remotes");

        let mut candidates: Vec<PathBuf> = Vec::new();
        match (&gi.upstream, &gi.branch) {
            (Some(up), _) => candidates.push(refs_log.join(up)),
            (None, Some(branch)) => {
                for remote in &gi.remotes {
                    candidates.push(refs_log.join(&remote.name).join(branch));
                }
            }
            _ => {}
        }

        let mut push_count = 0u64;
        let mut last_ts = 0i64;
        let mut found = false;
        for cand in &candidates {
            if let Ok(content) = std::fs::read_to_string(cand) {
                found = true;
                for line in content.lines() {
                    if !line.contains("update by push") {
                        continue;
                    }
                    push_count += 1;
                    let head = line.split('\t').next().unwrap_or("");
                    let fields: Vec<&str> = head.split(' ').collect();
                    if let Some(ts) = fields.get(4).and_then(|t| t.parse::<i64>().ok()) {
                        if ts > last_ts {
                            last_ts = ts;
                        }
                    }
                }
            }
        }
        if found {
            gi.push_count = Some(push_count);
            if last_ts > 0 {
                gi.last_push = Some(fmt_date(last_ts / 86400));
            }
        }
    }

    gi
}

/// `git init` inside the project directory; seeds a Godot `.gitignore`
/// when the project does not have one yet.
pub async fn init(project: &Path) -> Result<String, String> {
    let out = run_git(project, &["init"]).await?;
    let gitignore = project.join(".gitignore");
    if !gitignore.exists() {
        std::fs::write(&gitignore, GODOT_GITIGNORE).map_err(|e| e.to_string())?;
    }
    Ok(out)
}

const GODOT_GITIGNORE: &str = "\
# Godot 4+ specific ignores
.godot/
/android/

# Godot-specific ignores
.import/
export.cfg
export_credentials.cfg

# Imported translations (automatically generated from CSV files)
*.translation

# Mono-specific ignores
.mono/
data_*/
mono_crash.*.json
";

/// Add (or update) the `origin` remote.
pub async fn set_remote(project: &Path, url: &str) -> Result<(), String> {
    match run_git(project, &["remote", "get-url", "origin"]).await {
        Ok(_) => run_git(project, &["remote", "set-url", "origin", url])
            .await
            .map(|_| ()),
        Err(_) => run_git(project, &["remote", "add", "origin", url])
            .await
            .map(|_| ()),
    }
}

// ---------------------------------------------------------------------------
// GitHub integration: credentials via git credential fill, REST via curl.
// ---------------------------------------------------------------------------

#[derive(Clone)]
struct GithubCred {
    user: String,
    token: String,
}

static CRED: std::sync::Mutex<Option<GithubCred>> = std::sync::Mutex::new(None);

/// Reads (and caches) the GitHub username/token from Git Credential Manager.
async fn github_credentials() -> Result<GithubCred, String> {
    if let Some(cred) = CRED.lock().unwrap().clone() {
        return Ok(cred);
    }

    let mut child = Command::new("git")
        .args(["credential", "fill"])
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())?;
    {
        use tokio::io::AsyncWriteExt;
        let mut stdin = child
            .stdin
            .take()
            .ok_or_else(|| "credential fill: no stdin".to_string())?;
        stdin
            .write_all(b"protocol=https\nhost=github.com\n\n")
            .await
            .map_err(|e| e.to_string())?;
    }
    let out = child.wait_with_output().await.map_err(|e| e.to_string())?;
    let text = String::from_utf8_lossy(&out.stdout).to_string();

    let mut user = String::new();
    let mut token = String::new();
    for line in text.lines() {
        if let Some(v) = line.strip_prefix("username=") {
            user = v.to_string();
        }
        if let Some(v) = line.strip_prefix("password=") {
            token = v.to_string();
        }
    }
    if token.is_empty() {
        return Err("No GitHub credentials found via `git credential fill`.".into());
    }

    let cred = GithubCred { user, token };
    *CRED.lock().unwrap() = Some(cred.clone());
    Ok(cred)
}

/// Minimal GitHub REST call; returns (http status, body).
async fn gh_curl(method: &str, path: &str, body: Option<&str>) -> Result<(u16, String), String> {
    let cred = github_credentials().await?;
    let url = format!("https://api.github.com{path}");

    let mut cmd = Command::new("curl");
    cmd.args([
        "-sS",
        "-X",
        method,
        "-H",
        &format!("Authorization: Bearer {}", cred.token),
        "-H",
        "Accept: application/vnd.github+json",
        "-H",
        "User-Agent: SheppyiGodot",
        "-w",
        "\n%{http_code}",
    ]);
    if let Some(b) = body {
        cmd.args(["-d", b]);
    }
    cmd.arg(&url);

    let out = cmd.output().await.map_err(|e| e.to_string())?;
    let text = String::from_utf8_lossy(&out.stdout).to_string();
    let (code_str, body_text) = match text.rfind('\n') {
        Some(idx) => (&text[idx + 1..], &text[..idx]),
        None => ("0", text.as_str()),
    };
    let code: u16 = code_str.trim().parse().unwrap_or(0);
    if code == 0 {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok((code, body_text.to_string()))
}

fn clone_url_from(body: &str) -> Option<String> {
    let value: serde_json::Value = serde_json::from_str(body).ok()?;
    value.get("clone_url")?.as_str().map(str::to_string)
}

/// Ensures a (private) GitHub repo named `name` exists under the
/// authenticated user and returns its clone URL.
async fn ensure_github_repo(name: &str, private: bool) -> Result<String, String> {
    let cred = github_credentials().await?;
    let (code, body) =
        gh_curl("GET", &format!("/repos/{}/{}", cred.user, name), None).await?;
    if code == 200 {
        return clone_url_from(&body)
            .ok_or_else(|| "GitHub response without clone_url".to_string());
    }
    if code != 404 {
        return Err(format!("GitHub API check failed (HTTP {code})"));
    }

    let payload = serde_json::json!({
        "name": name,
        "private": private,
        "description": "Godot project managed via the SheppyiGodot hub",
    })
    .to_string();
    let (code, body) = gh_curl("POST", "/user/repos", Some(&payload)).await?;
    if code != 201 {
        let snippet: String = body.chars().take(200).collect();
        return Err(format!("GitHub repo creation failed (HTTP {code}): {snippet}"));
    }
    clone_url_from(&body).ok_or_else(|| "GitHub response without clone_url".to_string())
}

/// Pushes the current branch to `origin`. On the first push (no remote yet)
/// a private GitHub repo named after the project folder is created first.
pub async fn push(project: &Path) -> Result<(GitInfo, String), String> {
    let branch = try_git(project, &["symbolic-ref", "--short", "-q", "HEAD"])
        .await
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "main".to_string());

    let has_origin = run_git(project, &["remote", "get-url", "origin"]).await.is_ok();
    let mut parts: Vec<String> = Vec::new();
    if !has_origin {
        let name = project
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .ok_or_else(|| "Project folder has no name.".to_string())?;
        let url = ensure_github_repo(&name, true).await?;
        parts.push(format!("created private repo {url}"));
        run_git(project, &["remote", "add", "origin", &url]).await?;
    }

    let out = Command::new("git")
        .arg("-C")
        .arg(project)
        .args(["push", "-u", "origin", &branch])
        .output()
        .await
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }

    let stderr = String::from_utf8_lossy(&out.stderr).to_string();
    let push_line = stderr
        .lines()
        .find(|l| {
            l.contains("->") || l.contains("up-to-date") || l.contains("new branch")
        })
        .map(str::trim)
        .unwrap_or("");
    if !push_line.is_empty() {
        parts.push(push_line.to_string());
    }
    if parts.is_empty() {
        parts.push(format!("pushed to origin/{branch}"));
    }

    Ok((info(project).await, parts.join(" · ")))
}
