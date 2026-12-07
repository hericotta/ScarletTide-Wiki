use serde_json::Value;

/// JavaScript-style stringification for ID comparisons.
///
/// The TypeScript pipeline compares IDs after JavaScript coercion. Keeping the
/// same rules here avoids treating `1` and `"1"` as different IDs in Rust
/// diagnostics.
pub fn js_string(value: &Value) -> String {
    match value {
        Value::Null => "null".to_string(),
        Value::Bool(value) => value.to_string(),
        Value::Number(value) => {
            if let Some(integer) = value.as_i64() {
                integer.to_string()
            } else if let Some(integer) = value.as_u64() {
                integer.to_string()
            } else if let Some(float) = value.as_f64() {
                if float.is_finite() && float.fract() == 0.0 {
                    format!("{float:.0}")
                } else {
                    float.to_string()
                }
            } else {
                value.to_string()
            }
        }
        Value::String(value) => value.clone(),
        Value::Array(values) => values
            .iter()
            .map(|value| match value {
                Value::Null => String::new(),
                value => js_string(value),
            })
            .collect::<Vec<_>>()
            .join(","),
        Value::Object(_) => "[object Object]".to_string(),
    }
}

/// A structural JSON type name. Integral numbers are distinguished from
/// non-integral numbers so schema detection can report field shapes precisely.
pub fn value_type(value: &Value) -> &'static str {
    match value {
        Value::Null => "null",
        Value::Bool(_) => "boolean",
        Value::Number(number) => {
            if number.as_i64().is_some() || number.as_u64().is_some() {
                "integer"
            } else {
                "number"
            }
        }
        Value::String(_) => "string",
        Value::Array(_) => "array",
        Value::Object(_) => "object",
    }
}

/// Numeric JSON types share one family. Mixed-type detection should not flag a
/// field merely because it contains both `1` and `1.5`.
pub fn type_family(value_type: &str) -> &str {
    match value_type {
        "integer" | "number" => "number",
        other => other,
    }
}

#[cfg(test)]
mod tests {
    use super::{js_string, type_family, value_type};
    use serde_json::json;

    #[test]
    fn stringifies_ids_like_javascript() {
        assert_eq!(js_string(&json!(1)), "1");
        assert_eq!(js_string(&json!(1.5)), "1.5");
        assert_eq!(js_string(&json!("1")), "1");
        assert_eq!(js_string(&json!(null)), "null");
        assert_eq!(js_string(&json!([1, null, 2])), "1,,2");
        assert_eq!(js_string(&json!({"a": 1})), "[object Object]");
    }

    #[test]
    fn distinguishes_integer_and_number_but_shares_the_number_family() {
        assert_eq!(value_type(&json!(1)), "integer");
        assert_eq!(value_type(&json!(1.5)), "number");
        assert_eq!(type_family("integer"), "number");
        assert_eq!(type_family("number"), "number");
        assert_eq!(type_family("string"), "string");
    }
}
