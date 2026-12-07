use serde::Serialize;
use serde_json::Value;
use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::time;

pub const CONTRACT_VERSION: &str = "1.0.0";

static NEXT_OPERATION_SEQUENCE: AtomicU64 = AtomicU64::new(0);

// These variants are part of the v1 schema even when the first operation
// does not emit them yet.
#[allow(dead_code)]
#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    Ok,
    Warning,
    Failed,
    Skipped,
    Partial,
}

#[allow(dead_code)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Severity {
    Error,
    Warning,
    Info,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Issue {
    pub code: String,
    pub severity: Severity,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub details: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hint: Option<String>,
}

impl Issue {
    pub fn error(code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            code: code.into(),
            severity: Severity::Error,
            message: message.into(),
            path: None,
            details: None,
            hint: None,
        }
    }

    pub fn warning(code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            code: code.into(),
            severity: Severity::Warning,
            message: message.into(),
            path: None,
            details: None,
            hint: None,
        }
    }

    pub fn with_path(mut self, path: impl Into<String>) -> Self {
        self.path = Some(path.into());
        self
    }

    pub fn with_details(mut self, details: Value) -> Self {
        self.details = Some(details);
        self
    }

    #[allow(dead_code)]
    pub fn with_hint(mut self, hint: impl Into<String>) -> Self {
        self.hint = Some(hint.into());
        self
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InputRecord {
    pub role: String,
    pub path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sha256: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bytes: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exists: Option<bool>,
}

impl InputRecord {
    pub fn new(role: impl Into<String>, path: impl Into<String>) -> Self {
        Self {
            role: role.into(),
            path: path.into(),
            sha256: None,
            bytes: None,
            exists: None,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtifactRecord {
    pub kind: String,
    pub path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sha256: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bytes: Option<u64>,
}

impl ArtifactRecord {
    pub fn new(kind: impl Into<String>, path: impl Into<String>) -> Self {
        Self {
            kind: kind.into(),
            path: path.into(),
            sha256: None,
            bytes: None,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Envelope {
    pub contract_version: &'static str,
    pub operation: String,
    pub operation_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub parent_operation_id: Option<String>,
    pub status: Status,
    pub exit_code: i32,
    pub started_at: String,
    pub finished_at: String,
    pub inputs: Vec<InputRecord>,
    pub outputs: Vec<ArtifactRecord>,
    pub reports: Vec<ArtifactRecord>,
    pub summary: Value,
    pub errors: Vec<Issue>,
    pub warnings: Vec<Issue>,
}

impl Envelope {
    pub fn new(
        operation: impl Into<String>,
        operation_id: impl Into<String>,
        started_at: impl Into<String>,
    ) -> Self {
        Self {
            contract_version: CONTRACT_VERSION,
            operation: operation.into(),
            operation_id: operation_id.into(),
            parent_operation_id: None,
            status: Status::Ok,
            exit_code: 0,
            started_at: started_at.into(),
            finished_at: String::new(),
            inputs: Vec::new(),
            outputs: Vec::new(),
            reports: Vec::new(),
            summary: Value::Object(serde_json::Map::new()),
            errors: Vec::new(),
            warnings: Vec::new(),
        }
    }

    pub fn finalize(mut self) -> Self {
        self.finished_at = time::now_rfc3339();
        if !self.errors.is_empty() {
            self.status = Status::Failed;
            self.exit_code = 1;
        } else if !self.warnings.is_empty() {
            self.status = Status::Warning;
            self.exit_code = 0;
        } else {
            self.status = Status::Ok;
            self.exit_code = 0;
        }
        self
    }

    pub fn to_json_pretty(&self) -> Result<String, serde_json::Error> {
        serde_json::to_string_pretty(self)
    }
}

pub fn new_operation_id() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or_default();
    let sequence = NEXT_OPERATION_SEQUENCE.fetch_add(1, Ordering::Relaxed);
    format!("op-{nanos:032x}-{:x}-{sequence:x}", std::process::id())
}

/// Writes an operation report. The caller owns the decision to write;
/// this function is not used by the source-verification path unless
/// `--report` is explicitly supplied.
pub fn write_report(path: &Path, json: &str) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent)?;
        }
    }

    let mut payload = String::with_capacity(json.len() + 1);
    payload.push_str(json);
    payload.push('\n');
    fs::write(path, payload)
}

#[cfg(test)]
mod tests {
    use super::{Envelope, new_operation_id};

    #[test]
    fn operation_ids_are_unique_and_well_formed() {
        let first = new_operation_id();
        let second = new_operation_id();
        assert!(first.starts_with("op-"));
        assert!(second.starts_with("op-"));
        assert_ne!(first, second);
    }

    #[test]
    fn envelope_serializes_the_required_v1_fields() {
        let envelope = Envelope::new(
            "source.verify",
            "op-00000000000000000000000000000001-1-0",
            "2026-12-07T00:00:00.000Z",
        )
        .finalize();
        let value = serde_json::to_value(envelope).unwrap();

        for field in [
            "contractVersion",
            "operation",
            "operationId",
            "status",
            "exitCode",
            "startedAt",
            "finishedAt",
            "inputs",
            "outputs",
            "reports",
            "summary",
            "errors",
            "warnings",
        ] {
            assert!(value.get(field).is_some(), "missing envelope field {field}");
        }

        assert_eq!(value["contractVersion"], "1.0.0");
        assert_eq!(value["status"], "ok");
        assert_eq!(value["exitCode"], 0);
        assert!(value.get("parentOperationId").is_none());
    }

    #[test]
    fn published_contract_schema_is_valid_json() {
        let schema = include_str!("../../../contracts/v1/operation-envelope.schema.json");
        let value: serde_json::Value = serde_json::from_str(schema).unwrap();
        assert_eq!(value["properties"]["contractVersion"]["const"], "1.0.0");
        assert_eq!(value["$defs"]["issue"]["required"][0], "code");
    }
}
