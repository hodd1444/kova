use std::collections::HashMap;

/// Lightweight Valve KeyValues (VDF / ACF) tree node.
#[derive(Debug, Clone)]
pub enum VdfValue {
    Str(String),
    Map(HashMap<String, VdfValue>),
}

impl VdfValue {
    pub fn as_str(&self) -> Option<&str> {
        match self {
            VdfValue::Str(s) => Some(s.as_str()),
            _ => None,
        }
    }

    pub fn as_map(&self) -> Option<&HashMap<String, VdfValue>> {
        match self {
            VdfValue::Map(m) => Some(m),
            _ => None,
        }
    }

    /// Case-insensitive lookup inside a map node.
    pub fn get_ci(&self, key: &str) -> Option<&VdfValue> {
        let map = self.as_map()?;
        if let Some(v) = map.get(key) {
            return Some(v);
        }
        let lower = key.to_lowercase();
        map.iter()
            .find(|(k, _)| k.to_lowercase() == lower)
            .map(|(_, v)| v)
    }

    pub fn get_str_ci(&self, key: &str) -> Option<&str> {
        self.get_ci(key)?.as_str()
    }
}

/// Parses Valve KeyValues format (`"key" "value"` and `"key" { ... }`).
pub fn parse_vdf(input: &str) -> Option<VdfValue> {
    let tokens = tokenize(input);
    let mut pos = 0;
    let map = parse_map(&tokens, &mut pos, false);
    Some(VdfValue::Map(map))
}

#[derive(Debug, PartialEq)]
enum Token {
    Str(String),
    LBrace,
    RBrace,
}

fn tokenize(input: &str) -> Vec<Token> {
    let mut tokens = Vec::new();
    let bytes = input.as_bytes();
    let len = bytes.len();
    let mut i = 0;

    while i < len {
        let b = bytes[i];
        // Skip whitespace
        if b.is_ascii_whitespace() {
            i += 1;
            continue;
        }
        // Skip // line comments
        if b == b'/' && i + 1 < len && bytes[i + 1] == b'/' {
            while i < len && bytes[i] != b'\n' {
                i += 1;
            }
            continue;
        }
        match b {
            b'{' => {
                tokens.push(Token::LBrace);
                i += 1;
            }
            b'}' => {
                tokens.push(Token::RBrace);
                i += 1;
            }
            b'"' => {
                i += 1;
                let mut s = String::new();
                while i < len {
                    let c = bytes[i];
                    if c == b'\\' && i + 1 < len {
                        let next = bytes[i + 1];
                        match next {
                            b'n' => {
                                s.push('\n');
                                i += 2;
                            }
                            b't' => {
                                s.push('\t');
                                i += 2;
                            }
                            b'"' => {
                                s.push('"');
                                i += 2;
                            }
                            b'\\' => {
                                s.push('\\');
                                i += 2;
                            }
                            _ => {
                                // Preserve UTF-8 multi-byte characters cleanly after unescaped backslash
                                s.push('\\');
                                if let Some(ch) = input[i + 1..].chars().next() {
                                    s.push(ch);
                                    i += 1 + ch.len_utf8();
                                } else {
                                    i += 1;
                                }
                            }
                        }
                    } else if c == b'"' {
                        i += 1;
                        break;
                    } else {
                        // Preserve UTF-8 cleanly
                        if let Some(ch) = input[i..].chars().next() {
                            s.push(ch);
                            i += ch.len_utf8();
                        } else {
                            break;
                        }
                    }
                }
                tokens.push(Token::Str(s));
            }
            _ => {
                // Unquoted token
                let start = i;
                while i < len
                    && !bytes[i].is_ascii_whitespace()
                    && bytes[i] != b'{'
                    && bytes[i] != b'}'
                    && bytes[i] != b'"'
                {
                    i += 1;
                }
                if i > start {
                    tokens.push(Token::Str(input[start..i].to_string()));
                }
            }
        }
    }

    tokens
}

fn parse_map(tokens: &[Token], pos: &mut usize, stop_at_rbrace: bool) -> HashMap<String, VdfValue> {
    let mut map = HashMap::new();
    while *pos < tokens.len() {
        match &tokens[*pos] {
            Token::RBrace => {
                *pos += 1;
                if stop_at_rbrace {
                    break;
                }
            }
            Token::Str(key) => {
                let key = key.clone();
                *pos += 1;
                if *pos >= tokens.len() {
                    break;
                }
                match &tokens[*pos] {
                    Token::Str(val) => {
                        map.insert(key, VdfValue::Str(val.clone()));
                        *pos += 1;
                    }
                    Token::LBrace => {
                        *pos += 1;
                        let child = parse_map(tokens, pos, true);
                        map.insert(key, VdfValue::Map(child));
                    }
                    Token::RBrace => {}
                }
            }
            Token::LBrace => {
                *pos += 1;
            }
        }
    }
    map
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_libraryfolders_and_acf() {
        let sample = r#"
        "libraryfolders"
        {
            "0"
            {
                "path"      "C:\\Program Files (x86)\\Steam"
                "apps"
                {
                    "1245620"   "68000000000"
                }
            }
            "1"
            {
                "path"      "D:\\SteamLibrary"
            }
        }
        "#;
        let root = parse_vdf(sample).unwrap();
        let libs = root.get_ci("libraryfolders").unwrap().as_map().unwrap();
        assert_eq!(libs.len(), 2);
        assert_eq!(
            libs.get("1").unwrap().get_str_ci("path"),
            Some("D:\\SteamLibrary")
        );
    }

    #[test]
    fn test_parse_localconfig_playtime() {
        let sample = r#"
        "UserLocalConfigStore"
        {
            "Software"
            {
                "Valve"
                {
                    "Steam"
                    {
                        "apps"
                        {
                            "1245620"
                            {
                                "LastPlayed" "1733900000"
                                "Playtime" "7480"
                            }
                        }
                    }
                }
            }
        }
        "#;
        let root = parse_vdf(sample).unwrap();
        let app = root
            .get_ci("UserLocalConfigStore")
            .and_then(|v| v.get_ci("Software"))
            .and_then(|v| v.get_ci("Valve"))
            .and_then(|v| v.get_ci("Steam"))
            .and_then(|v| v.get_ci("apps"))
            .and_then(|v| v.get_ci("1245620"))
            .unwrap();
        assert_eq!(app.get_str_ci("Playtime"), Some("7480"));
        assert_eq!(app.get_str_ci("LastPlayed"), Some("1733900000"));
    }
}
