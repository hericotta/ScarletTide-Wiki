use crate::contract::Issue;
use serde_json::json;
use std::collections::HashSet;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SumEntry {
    pub expected_sha256: String,
    pub path: String,
    pub line: usize,
}

#[derive(Debug, Clone)]
pub struct ParsedSums {
    pub entries: Vec<SumEntry>,
    pub issues: Vec<Issue>,
}

/// Parses the standard `sha256sum` line formats:
/// `<64 hex characters><whitespace><path>` for text entries and
/// `<64 hex characters><whitespace>*<path>` for binary entries.
pub fn parse(content: &str, manifest_path: &str) -> ParsedSums {
    let mut entries = Vec::new();
    let mut issues = Vec::new();
    let mut seen = HashSet::new();

    for (index, raw_line) in content.lines().enumerate() {
        let line_number = index + 1;
        let line = raw_line.trim_end_matches('\r');
        if line.trim().is_empty() || line.trim_start().starts_with('#') {
            continue;
        }

        let separator = line
            .char_indices()
            .find_map(|(offset, character)| character.is_whitespace().then_some(offset));
        let Some(separator) = separator else {
            issues.push(
                Issue::error(
                    "SOURCE_MANIFEST_PARSE_FAILED",
                    format!(
                        "Line {line_number} in {manifest_path} is not a valid sha256sum entry."
                    ),
                )
                .with_path(manifest_path)
                .with_details(json!({ "line": line_number })),
            );
            continue;
        };

        let hash = &line[..separator];
        let raw_path = line[separator..].trim_start_matches(char::is_whitespace);
        let path = raw_path.strip_prefix('*').unwrap_or(raw_path);
        if hash.len() != 64 || !hash.bytes().all(|byte| byte.is_ascii_hexdigit()) {
            issues.push(
                Issue::error(
                    "SOURCE_MANIFEST_HASH_INVALID",
                    format!(
                        "Line {line_number} in {manifest_path} does not contain a 64-character hexadecimal SHA-256 digest."
                    ),
                )
                .with_path(manifest_path)
                .with_details(json!({ "line": line_number })),
            );
            continue;
        }

        if path.trim().is_empty() {
            issues.push(
                Issue::error(
                    "SOURCE_MANIFEST_PATH_EMPTY",
                    format!("Line {line_number} in {manifest_path} has an empty path."),
                )
                .with_path(manifest_path)
                .with_details(json!({ "line": line_number })),
            );
            continue;
        }

        if !seen.insert(path.to_string()) {
            issues.push(
                Issue::warning(
                    "SOURCE_MANIFEST_DUPLICATE_ENTRY",
                    format!(
                        "Line {line_number} in {manifest_path} repeats the path {path}; the duplicate will still be verified."
                    ),
                )
                .with_path(manifest_path)
                .with_details(json!({ "line": line_number, "duplicatePath": path })),
            );
        }

        entries.push(SumEntry {
            expected_sha256: hash.to_ascii_lowercase(),
            path: path.to_string(),
            line: line_number,
        });
    }

    ParsedSums { entries, issues }
}

#[cfg(test)]
mod tests {
    use super::parse;
    use crate::contract::Severity;

    const HELLO_HASH: &str = "5891b5b522d5df086d0ff0b110fbd9d21bb4fc7163af34d08286a2e846f6be03";

    #[test]
    fn parses_comments_blank_lines_and_standard_entries() {
        let input = format!(
            "# comment\n\n{HELLO_HASH}  data/source/hello.txt\r\n{HELLO_HASH} *data/source/binary.txt\n"
        );
        let parsed = parse(&input, "SHA256SUMS");
        assert_eq!(parsed.entries.len(), 2);
        assert_eq!(parsed.entries[0].path, "data/source/hello.txt");
        assert_eq!(parsed.entries[1].path, "data/source/binary.txt");
        assert_eq!(parsed.entries[0].line, 3);
        assert!(parsed.issues.is_empty());
    }

    #[test]
    fn reports_invalid_lines_without_stopping() {
        let input = format!(
            "not-a-hash  data/source/bad.txt\n{HELLO_HASH} data/source/one-space.txt\n{HELLO_HASH}  data/source/good.txt\n"
        );
        let parsed = parse(&input, "SHA256SUMS");
        assert_eq!(parsed.entries.len(), 2);
        assert_eq!(parsed.entries[0].path, "data/source/one-space.txt");
        assert_eq!(parsed.entries[1].path, "data/source/good.txt");
        assert_eq!(parsed.issues.len(), 1);
        assert!(
            parsed
                .issues
                .iter()
                .all(|issue| issue.severity == Severity::Error)
        );
    }

    #[test]
    fn warns_about_duplicate_paths_but_keeps_both_entries() {
        let input =
            format!("{HELLO_HASH}  data/source/hello.txt\n{HELLO_HASH}  data/source/hello.txt\n");
        let parsed = parse(&input, "SHA256SUMS");
        assert_eq!(parsed.entries.len(), 2);
        assert_eq!(parsed.issues.len(), 1);
        assert_eq!(parsed.issues[0].severity, Severity::Warning);
    }
}
