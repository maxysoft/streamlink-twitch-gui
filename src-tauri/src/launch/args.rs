use std::sync::LazyLock;

use regex::{Captures, Regex};

static SUBSTITUTION: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)(\{)?\{([a-z]+)\}(\})?").unwrap());

pub struct Subst<'a> {
    pub names: &'static [&'static str],
    pub value: Option<&'a str>,
}

fn lookup(substs: &[Subst], escaped: bool, name: &str) -> Option<String> {
    if escaped {
        return None;
    }
    let name = name.to_lowercase();
    let value = substs
        .iter()
        .find(|s| s.names.contains(&name.as_str()))?
        .value?;
    Some(value.split_whitespace().collect::<Vec<_>>().join(" "))
}

fn right<'a>(captures: &'a Captures) -> &'a str {
    captures.get(3).map_or("", |m| m.as_str())
}

pub fn substitute(substs: &[Subst], text: &str) -> String {
    SUBSTITUTION
        .replace_all(text, |c: &Captures| {
            match lookup(substs, c.get(1).is_some(), &c[2]) {
                Some(value) => format!("{value}{}", right(c)),
                None => c[0].to_owned(),
            }
        })
        .into_owned()
}

pub fn substitute_quoted(substs: &[Subst], text: &str) -> String {
    substitute_quoted_on(substs, text, cfg!(windows))
}

fn substitute_quoted_on(substs: &[Subst], text: &str, windows: bool) -> String {
    let option_start = |s: &str| s.starts_with('-') || (windows && s.starts_with('/'));
    shlex_tokens(text)
        .into_iter()
        .filter_map(|(text, quoted)| {
            let mut arg = String::new();
            let mut last = 0;
            let mut value_start = None;
            for c in SUBSTITUTION.captures_iter(&text) {
                let all = c.get(0).unwrap();
                arg.push_str(&text[last..all.start()]);
                last = all.end();
                let Some(mut value) = lookup(substs, c.get(1).is_some(), &c[2]) else {
                    arg.push_str(all.as_str());
                    continue;
                };
                value = value.replace('{', "{{").replace('}', "}}");
                if arg.is_empty() && option_start(&value) {
                    value.insert(0, ' ');
                }
                value_start.get_or_insert(arg.len());
                arg.push_str(&value);
                arg.push_str(right(&c));
            }
            arg.push_str(&text[last..]);
            if let Some(start) = value_start {
                let in_name = if arg.starts_with('-') && !arg.starts_with("--") {
                    start <= 1
                } else {
                    arg.find('=').is_none_or(|eq| start <= eq)
                };
                if option_start(&arg) && in_name {
                    arg.insert(0, ' ');
                }
            }
            (!arg.is_empty() || quoted).then(|| shlex_quote(&arg))
        })
        .collect::<Vec<_>>()
        .join(" ")
}

fn shlex_quote(s: &str) -> String {
    let safe = !s.is_empty()
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() || "_@%+=:,./-".contains(c));
    if safe {
        s.to_owned()
    } else {
        format!("'{}'", s.replace('\'', r"'\''"))
    }
}

fn shlex_tokens(s: &str) -> Vec<(String, bool)> {
    let chars: Vec<char> = s.chars().collect();
    let mut tokens: Vec<(String, bool)> = Vec::new();
    let mut in_token = false;
    let mut quote = None;
    let mut i = 0;
    while i < chars.len() {
        let mut c = chars[i];
        i += 1;
        if quote.is_none() && matches!(c, ' ' | '\t' | '\r' | '\n') {
            in_token = false;
            continue;
        }
        if !in_token {
            tokens.push((String::new(), false));
            in_token = true;
        }
        let token = tokens.last_mut().unwrap();
        if let Some(q) = quote {
            if c == q {
                quote = None;
                continue;
            }
            if q == '"' && c == '\\' && matches!(chars.get(i), Some('"' | '\\')) {
                c = chars[i];
                i += 1;
            }
        } else if c == '\'' || c == '"' {
            quote = Some(c);
            token.1 = true;
            continue;
        } else if c == '\\' && i < chars.len() {
            c = chars[i];
            i += 1;
        }
        token.0.push(c);
    }
    tokens
}

pub fn tokenize(s: &str) -> Vec<String> {
    let chars: Vec<char> = s.chars().collect();
    let mut output = Vec::new();
    let mut buffer = String::new();
    let mut quoted = None;
    let mut escaped = false;
    let mut flush = |buffer: &mut String| {
        if !buffer.is_empty() {
            output.push(std::mem::take(buffer));
        }
    };
    for (i, &c) in chars.iter().enumerate() {
        if escaped {
            if !matches!(c, '\\' | '\'' | '"') {
                buffer.push('\\');
                escaped = false;
            }
        } else if c == '\\' {
            escaped = true;
            continue;
        }
        if c == ' ' {
            if quoted.is_some() {
                buffer.push(c);
            } else {
                flush(&mut buffer);
            }
        } else if !escaped && (c == '"' || c == '\'') {
            if quoted == Some(c) {
                flush(&mut buffer);
                quoted = None;
            } else if quoted.is_some() {
                buffer.push(c);
            } else {
                if i > 0 && chars[i - 1] == ' ' {
                    flush(&mut buffer);
                }
                quoted = Some(c);
            }
        } else {
            buffer.push(c);
        }
        escaped = false;
    }
    if !buffer.is_empty() {
        if let Some(q) = quoted {
            buffer.insert(0, q);
        }
        if escaped {
            buffer.push('\\');
        }
        flush(&mut buffer);
    }
    output
}

#[cfg(test)]
pub(crate) fn shlex_split(s: &str) -> Vec<String> {
    let chars: Vec<char> = s.chars().collect();
    let mut tokens = Vec::new();
    let mut token: Option<String> = None;
    let mut quote = None;
    let mut i = 0;
    while i < chars.len() {
        let mut c = chars[i];
        match quote {
            Some('\'') => {
                if c == '\'' {
                    quote = None;
                } else {
                    token.get_or_insert_default().push(c);
                }
            }
            Some(_) => {
                if c == '"' {
                    quote = None;
                } else {
                    if c == '\\' && matches!(chars.get(i + 1), Some('"' | '\\')) {
                        i += 1;
                        c = chars[i];
                    }
                    token.get_or_insert_default().push(c);
                }
            }
            None if " \t\r\n".contains(c) => tokens.extend(token.take()),
            None => {
                let t = token.get_or_insert_default();
                if c == '\'' || c == '"' {
                    quote = Some(c);
                } else if c == '\\' {
                    i += 1;
                    t.push(*chars.get(i).expect("No escaped character"));
                } else {
                    t.push(c);
                }
            }
        }
        i += 1;
    }
    assert!(quote.is_none(), "No closing quotation");
    tokens.extend(token);
    tokens
}

#[cfg(test)]
mod tests {
    use super::*;

    const fn sub<'a>(names: &'static [&'static str], value: &'a str) -> Subst<'a> {
        Subst {
            names,
            value: Some(value),
        }
    }

    fn unescape_curlies(s: &str) -> String {
        s.replace("{{", "{").replace("}}", "}")
    }

    #[test]
    fn substitutions() {
        let foo = |v| sub(&["foo"], v);
        assert_eq!(substitute(&[sub(&["foo"], "foo")], "{bar}"), "{bar}");
        let unknown = Subst {
            names: &["foo"],
            value: None,
        };
        assert_eq!(substitute(&[unknown], "{foo}"), "{foo}");
        assert_eq!(substitute(&[foo("foo")], "{foo}"), "foo");
        assert_eq!(
            substitute(&[sub(&["foo", "bar"], "foobar")], "{foo}{bar}"),
            "foobarfoobar"
        );
        assert_eq!(substitute(&[foo("foo")], "{FOO}"), "foo");
        let list = [foo("foo"), sub(&["bar"], "bar"), sub(&["baz"], "baz")];
        assert_eq!(substitute(&list, "{foo}{bar}{baz}"), "foobarbaz");
        assert_eq!(substitute(&[foo("bar")], "{{foo}}"), "{{foo}}");
        let nested = [foo("{bar}"), sub(&["bar"], "{baz}"), sub(&["baz"], "{foo}")];
        assert_eq!(substitute(&nested, "{foo}{bar}{baz}"), "{bar}{baz}{foo}");
        assert_eq!(
            substitute_quoted(&[foo("\";rm -rf / --no-preserve-root")], "\"{foo}\""),
            "'\";rm -rf / --no-preserve-root'"
        );
        assert_eq!(
            substitute_quoted(&[foo("';rm -rf / --no-preserve-root")], "'{foo}'"),
            r"''\'';rm -rf / --no-preserve-root'"
        );
        assert_eq!(
            substitute_quoted(&[foo(";rm -rf / --no-preserve-root")], "{foo}"),
            "';rm -rf / --no-preserve-root'"
        );
        assert_eq!(substitute_quoted(&[foo("\\")], "\"{foo}\""), r"'\'");
        assert_eq!(substitute_quoted(&[foo("a 😀 b")], "{foo}"), "'a 😀 b'");
        assert_eq!(
            substitute_quoted(&[foo("foo")], "--a=b \"\" {bar} '' c"),
            "--a=b '' '{bar}' '' c"
        );
        assert_eq!(substitute_quoted(&[foo("")], "a {foo} b"), "a b");
    }

    #[test]
    fn escaped_values_cannot_inject_player_arguments() {
        let titles = [
            r#"x\" --input-commands='run touch /tmp/pwned' --title=\""#,
            "x' --input-commands='run touch /tmp/pwned' --title='",
            r"x --input-commands=run\ touch\ /tmp/pwned --title=",
            r#"\' \" \\ \"#,
            r#""' {} {{}} \'""#,
            r"\ --input-commands=run",
            r"\\ --input-commands=run",
            "x\n--input-commands=run\t\"y'\\",
            "\\",
            "{filename} { } --script=x ; $(x) `x` \\ \"q\"",
        ];
        type Expected = fn(&str) -> Vec<String>;
        let templates: [(&str, Expected); 15] = [
            (r#"--title="{title}" --foo"#, |v| {
                vec![format!("--title={v}"), "--foo".into()]
            }),
            ("--title='{title}' --foo", |v| {
                vec![format!("--title={v}"), "--foo".into()]
            }),
            ("--title={title} --foo", |v| {
                vec![format!("--title={v}"), "--foo".into()]
            }),
            (r"--title='a\'{title} --foo", |v| {
                vec![format!(r"--title=a\{v}"), "--foo".into()]
            }),
            (r"C:\\Videos\{title} --foo", |v| {
                vec![format!(r"C:\Videos{v}"), "--foo".into()]
            }),
            (r"C:\\Videos\\{title} --foo", |v| {
                vec![format!(r"C:\Videos\{v}"), "--foo".into()]
            }),
            (r"C:\\Videos\\\{title} --foo", |v| {
                vec![format!(r"C:\Videos\{v}"), "--foo".into()]
            }),
            (r#""C:\Videos\{title}" --foo"#, |v| {
                vec![format!(r"C:\Videos\{v}"), "--foo".into()]
            }),
            (r#""C:\\Videos\\{title}" --foo"#, |v| {
                vec![format!(r"C:\Videos\{v}"), "--foo".into()]
            }),
            (r#""C:\\\{title}" --foo"#, |v| {
                vec![format!(r"C:\\{v}"), "--foo".into()]
            }),
            (r"'C:\Videos\{title}' --foo", |v| {
                vec![format!(r"C:\Videos\{v}"), "--foo".into()]
            }),
            (r"'C:\\{title}' --foo", |v| {
                vec![format!(r"C:\\{v}"), "--foo".into()]
            }),
            (r#""--title=$>{title}" --foo"#, |v| {
                vec![format!("--title=$>{v}"), "--foo".into()]
            }),
            (r#"--input-title-format "{{x}} - {title}" --foo"#, |v| {
                vec![
                    "--input-title-format".into(),
                    format!("{{x}} - {v}"),
                    "--foo".into(),
                ]
            }),
            (r#"--a "C:\Program Files\b" --title={title} --foo"#, |v| {
                vec![
                    "--a".into(),
                    r"C:\Program Files\b".into(),
                    format!("--title={v}"),
                    "--foo".into(),
                ]
            }),
        ];
        for (template, expected) in templates {
            for title in titles {
                let args = substitute_quoted(&[sub(&["title"], title)], template);
                let value = title.split_whitespace().collect::<Vec<_>>().join(" ");
                assert_eq!(
                    shlex_split(&unescape_curlies(&args)),
                    expected(&value),
                    "{template}: {title}"
                );
            }
        }
    }

    #[test]
    fn substituted_curly_braces_are_doubled_for_streamlink() {
        let args = substitute_quoted(&[sub(&["title"], "{filename} {")], "--title={title}");
        assert_eq!(args, "'--title={{filename}} {{'");
        let curlies = "} {foo} {{bar}} {{{baz}}} {{qux} {quux}} }{";
        assert_eq!(
            substitute_quoted(&[sub(&["curlies"], curlies)], "\"{curlies}\""),
            "'}} {{foo}} {{{{bar}}}} {{{{{{baz}}}}}} {{{{qux}} {{quux}}}} }}{{'"
        );
    }

    #[test]
    fn substituted_parameters_are_quoted() {
        let list = [
            sub(&["foo"], "f o o"),
            sub(&["bar"], "b a r"),
            sub(&["baz"], "b a z"),
        ];
        assert_eq!(
            substitute_quoted(&list, "{foo} \"{bar}\" '{baz}'"),
            "'f o o' 'b a r' 'b a z'"
        );
        let title = [sub(&["title"], "foo's \"bar\" \\")];
        for template in [
            "--title \"{title}\"",
            "--title '{title}'",
            "--title {title}",
        ] {
            assert_eq!(
                substitute_quoted(&title, template),
                r#"--title 'foo'\''s "bar" \'"#
            );
        }
    }

    #[test]
    fn values_cannot_add_player_options() {
        let context = |title| [sub(&["title"], title), sub(&["game"], "")];
        for template in [
            "{title} --foo",
            "\"{title}\" --foo",
            "{game}'{title}' --foo",
        ] {
            assert_eq!(
                shlex_split(&substitute_quoted(
                    &context("--input-commands=run"),
                    template
                )),
                [" --input-commands=run", "--foo"],
                "{template}"
            );
        }
        assert_eq!(
            shlex_split(&substitute_quoted(
                &context("--input-commands=run"),
                "--title={title} -x{game}"
            )),
            ["--title=--input-commands=run", "-x"]
        );
        let first = |title, template| {
            shlex_split(&substitute_quoted(&[sub(&["title"], title)], template)).remove(0)
        };
        for template in ["--{title} --foo", "--x{title}=1 --foo", "--{title}=1 --foo"] {
            for value in ["version", "version=1", "=x"] {
                assert!(
                    !first(value, template).starts_with('-'),
                    "{template} {value}"
                );
            }
        }
        for template in [
            "--{title}",
            "-{title}-version",
            "{title}--version",
            "-{title}x",
            "{title}-x",
        ] {
            assert!(!first("", template).starts_with('-'), "{template}");
        }
        for value in ["x", "-version", "x=1", "-x=1"] {
            assert!(!first(value, "-{title} --foo").starts_with('-'), "{value}");
        }
        for value in ["x", ""] {
            assert_eq!(
                shlex_split(&substitute_quoted(
                    &[sub(&["title"], value)],
                    "-T{title} --meta-title={title}"
                )),
                [format!("-T{value}"), format!("--meta-title={value}")]
            );
        }
    }

    #[test]
    fn placeholders_in_option_values_keep_options_intact() {
        let context = [sub(&["name"], "a"), sub(&["title"], "version=1")];
        assert_eq!(
            shlex_split(&substitute_quoted(&context, "--title={title} --foo")),
            ["--title=version=1", "--foo"]
        );
        assert_eq!(
            shlex_split(&substitute_quoted(
                &context,
                r#""--force-media-title={name} - {title}" "--title=$>{name} - {title}""#
            )),
            [
                "--force-media-title=a - version=1",
                "--title=$>a - version=1"
            ]
        );
        assert_eq!(
            shlex_split(&substitute_quoted(
                &context,
                r#"--input-title-format "{name} - {title}""#
            )),
            ["--input-title-format", "a - version=1"]
        );
    }

    #[test]
    fn values_cannot_add_switch_options_on_windows() {
        for (template, value) in [
            ("{title} --foo", "/shutdown"),
            ("\"{title}\" --foo", "/shutdown"),
            ("/{title} --foo", "shutdown"),
            ("/x{title} --foo", "y"),
            ("/{title}=1 --foo", "shutdown"),
            ("{title}/close --foo", ""),
        ] {
            let args = substitute_quoted_on(&[sub(&["title"], value)], template, true);
            assert!(
                !shlex_split(&args)[0].starts_with('/'),
                "{template} {value}"
            );
        }
        assert_eq!(
            shlex_split(&substitute_quoted_on(
                &[sub(&["title"], "x")],
                "/title={title} /play",
                true
            )),
            ["/title=x", "/play"]
        );
        assert_eq!(
            shlex_split(&substitute_quoted_on(
                &[sub(&["title"], "x")],
                "/tmp/{title}.log {title}",
                false
            )),
            ["/tmp/x.log", "x"]
        );
    }

    #[test]
    fn default_player_templates_pass_the_option_name_guard() {
        let players: serde_json::Value =
            serde_json::from_str(include_str!("../../../src/config/players.json")).unwrap();
        let mut templates = Vec::new();
        for player in players.as_object().unwrap().values() {
            for param in player["params"].as_array().unwrap() {
                let args = &param["args"];
                let all = match args.as_object() {
                    Some(map) => map.values().collect(),
                    None => vec![args],
                };
                templates.extend(
                    all.into_iter()
                        .filter_map(|a| a.as_str())
                        .filter(|a| a.contains('{')),
                );
            }
        }
        assert!(templates.len() >= 3);
        for template in templates {
            for value in ["a", ""] {
                let context = [
                    sub(&["name"], value),
                    sub(&["game"], value),
                    sub(&["status"], value),
                ];
                for windows in [false, true] {
                    assert_eq!(
                        shlex_split(&substitute_quoted_on(&context, template, windows)),
                        shlex_split(&substitute(&context, template)),
                        "{template}: {value:?}"
                    );
                }
            }
        }
    }

    #[test]
    fn tokenizes_custom_parameters() {
        let cases: [(&str, &[&str]); 7] = [
            ("--foo --bar", &["--foo", "--bar"]),
            ("--foo foo --bar bar", &["--foo", "foo", "--bar", "bar"]),
            (
                "--foo \"foo bar\" --bar 'baz qux'",
                &["--foo", "foo bar", "--bar", "baz qux"],
            ),
            ("--foo \"'foo'\"", &["--foo", "'foo'"]),
            (
                r#"--foo "foo \"bar\"" --bar 'baz \'qux\''"#,
                &["--foo", "foo \"bar\"", "--bar", "baz 'qux'"],
            ),
            ("--foo \"foo", &["--foo", "\"foo"]),
            (r"--foo \a\", &["--foo", r"\a\"]),
        ];
        for (input, expected) in cases {
            assert_eq!(tokenize(input), expected, "{input}");
        }
        let command = [
            "foo",
            "bar baz",
            "\"foo's bar\"",
            "'bar \"foo\"'",
            "baz=bar",
            "qux \"quux 123\"",
            "quux=\"qux 456\"",
            r#"param="value \"with quotes\"""#,
        ]
        .join(" ");
        assert_eq!(
            tokenize(&command),
            [
                "foo",
                "bar",
                "baz",
                "foo's bar",
                "bar \"foo\"",
                "baz=bar",
                "qux",
                "quux 123",
                "quux=qux 456",
                "param=value \"with quotes\""
            ]
        );
    }

    #[test]
    fn substitutes_each_custom_argument_without_splitting_values() {
        let value = r#"x" --foo 'bar' \baz {qux} {{quux}}"#;
        let substs = [
            sub(&["url"], "https://twitch.tv/foo"),
            sub(&["value"], value),
        ];
        let args: Vec<String> = tokenize(r#"--url={url} "{value}" '{value}' {value} {{value}}"#)
            .iter()
            .map(|token| substitute(&substs, token))
            .collect();
        assert_eq!(
            args,
            [
                "--url=https://twitch.tv/foo",
                value,
                value,
                value,
                "{{value}}"
            ]
        );
    }
}
