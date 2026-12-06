use clap::{Arg, Command, CommandFactory, Parser};
use log::LevelFilter;
use serde::Serialize;
use tauri::State;

/// A multi platform Twitch.tv browser for Streamlink
#[derive(Parser, Clone, Debug, Default, PartialEq, Serialize)]
#[command(version, ignore_errors = true, args_override_self = true)]
#[serde(rename_all = "camelCase")]
pub struct Cli {
    /// Start in the tray, without showing the window
    #[arg(long, visible_aliases = ["hide", "hidden"])]
    pub tray: bool,
    /// Minimize the window when it is shown first
    #[arg(long, visible_aliases = ["minimize", "minimized"])]
    pub min: bool,
    /// Maximize the window
    #[arg(long, visible_aliases = ["maximize", "maximized"])]
    pub max: bool,
    /// Reset the window size and position
    #[arg(long)]
    pub reset_window: bool,
    /// Log level: none, error, warn, info, debug or trace
    #[arg(long, short)]
    pub loglevel: Option<String>,
    /// Theme to apply
    #[arg(long)]
    pub theme: Option<String>,
    /// Launch the stream of a channel
    #[arg(long, value_name = "CHANNEL")]
    pub launch: Option<String>,
    /// Open a route
    #[arg(long, value_name = "ROUTE")]
    pub goto: Option<String>,
    #[arg(hide = true)]
    #[serde(skip)]
    rest: Vec<String>,
}

impl Cli {
    pub fn log_level(&self) -> LevelFilter {
        self.loglevel
            .as_deref()
            .and_then(|level| match level.to_ascii_lowercase().as_str() {
                "none" => Some(LevelFilter::Off),
                level => level.parse().ok(),
            })
            .unwrap_or(if cfg!(debug_assertions) {
                LevelFilter::Debug
            } else {
                LevelFilter::Info
            })
    }
}

pub fn parse(args: impl IntoIterator<Item = String>) -> Result<Cli, clap::Error> {
    Cli::try_parse_from(filter(&command(), args))
}

fn command() -> Command {
    let mut command = Cli::command();
    command.build();
    command
}

fn spellings(arg: &Arg) -> impl Iterator<Item = String> {
    let longs = arg
        .get_long()
        .into_iter()
        .chain(arg.get_all_aliases().unwrap_or_default());
    let shorts = arg
        .get_short()
        .into_iter()
        .chain(arg.get_all_short_aliases().unwrap_or_default());
    longs
        .map(|long| format!("--{long}"))
        .chain(shorts.map(|short| format!("-{short}")))
}

fn filter(command: &Command, args: impl IntoIterator<Item = String>) -> Vec<String> {
    let mut args = args.into_iter().peekable();
    let mut kept: Vec<String> = args.next().into_iter().collect();
    while let Some(arg) = args.next() {
        if !arg.starts_with('-') {
            kept.push(arg);
            continue;
        }
        let (flag, value) = arg
            .split_once('=')
            .map_or((arg.as_str(), None), |(flag, value)| (flag, Some(value)));
        let Some(known) = command
            .get_arguments()
            .find(|known| spellings(known).any(|s| s == flag))
        else {
            continue;
        };
        match (known.get_action().takes_values(), value) {
            (true, Some(_)) => kept.push(arg),
            (true, None) => {
                if let Some(value) = args.next_if(|next| !next.starts_with('-')) {
                    kept.extend([arg, value]);
                }
            }
            (false, Some("false")) => {}
            (false, _) => kept.push(flag.to_owned()),
        }
    }
    kept
}

#[tauri::command]
pub fn get_cli_args(cli: State<'_, Cli>) -> Cli {
    cli.inner().clone()
}

#[tauri::command]
pub fn is_debug_build() -> bool {
    cfg!(debug_assertions)
}

#[cfg(test)]
mod tests {
    use super::*;
    use clap::error::ErrorKind;

    fn args(args: &[&str]) -> Vec<String> {
        std::iter::once("streamlink-twitch-gui")
            .chain(args.iter().copied())
            .map(String::from)
            .collect()
    }

    fn cli(input: &[&str]) -> Cli {
        parse(args(input)).unwrap()
    }

    #[test]
    fn defaults() {
        assert_eq!(cli(&[]), Cli::default());
    }

    #[test]
    fn flags_and_values() {
        assert_eq!(
            cli(&[
                "--tray",
                "--max",
                "--min",
                "--reset-window",
                "--loglevel",
                "debug",
                "--theme",
                "dark",
                "--goto",
                "foo",
                "--launch=bar",
                "positional",
            ]),
            Cli {
                tray: true,
                min: true,
                max: true,
                reset_window: true,
                loglevel: Some("debug".into()),
                theme: Some("dark".into()),
                launch: Some("bar".into()),
                goto: Some("foo".into()),
                rest: vec!["positional".into()],
            }
        );
    }

    #[test]
    fn aliases() {
        let expected = Cli {
            tray: true,
            min: true,
            max: true,
            loglevel: Some("debug".into()),
            ..Cli::default()
        };
        assert_eq!(
            cli(&["--hide", "--maximize", "--minimize", "-l", "debug"]),
            expected
        );
        assert_eq!(
            cli(&["--hidden", "--maximized", "--minimized", "--loglevel=debug"]),
            expected
        );
    }

    #[test]
    fn second_launch_argv_drops_unknown_args() {
        let argv = [
            "/opt/streamlink-twitch-gui/streamlink-twitch-gui",
            "-psn_0_12345",
            "--no-sandbox",
            "--user-data-dir=/tmp/profile",
            "--enable-crashpad",
            "--goto",
            "/streams",
            "--flag-switches-begin",
            "--unknown",
            "value",
            "--launch",
            "foo",
            "--min",
        ];
        assert_eq!(
            parse(argv.map(String::from)).unwrap(),
            Cli {
                min: true,
                launch: Some("foo".into()),
                goto: Some("/streams".into()),
                rest: vec!["value".into()],
                ..Cli::default()
            }
        );
    }

    #[test]
    fn every_argument_and_alias_passes_the_filter() {
        let command = command();
        let mut flags = Vec::new();
        for arg in command.get_arguments() {
            let longs = arg
                .get_long()
                .into_iter()
                .chain(arg.get_all_aliases().unwrap_or_default());
            let shorts = arg
                .get_short()
                .into_iter()
                .chain(arg.get_all_short_aliases().unwrap_or_default());
            flags.extend(
                longs
                    .map(|long| format!("--{long}"))
                    .chain(shorts.map(|short| format!("-{short}"))),
            );
        }
        for flag in [
            "--help",
            "-V",
            "--hidden",
            "--minimized",
            "--maximize",
            "-l",
            "--reset-window",
        ] {
            assert!(flags.iter().any(|f| f == flag), "{flag}");
        }
        for flag in flags {
            let input = args(&[&flag, "x"]);
            assert_eq!(filter(&command, input.clone()), input);
        }
    }

    #[test]
    fn later_arguments_survive_a_bad_one_and_the_last_value_wins() {
        let expected = Cli {
            min: true,
            launch: Some("foo".into()),
            ..Cli::default()
        };
        assert_eq!(cli(&["--min=1", "--launch", "foo"]), expected);
        assert_eq!(cli(&["--loglevel", "--min", "--launch=foo"]), expected);
        assert_eq!(
            cli(&["--launch", "a", "--min", "--min", "--launch", "foo"]),
            expected
        );
        assert!(!cli(&["--min=false"]).min);
    }

    #[test]
    fn invalid_args_do_not_fail() {
        assert!(cli(&["--tray", "--max=yes"]).tray);
        assert!(cli(&["--min", "--loglevel"]).min);
    }

    #[test]
    fn help_and_version_are_reported() {
        let kind = |flag| parse(args(&[flag])).unwrap_err().kind();
        assert_eq!(kind("--help"), ErrorKind::DisplayHelp);
        assert_eq!(kind("-V"), ErrorKind::DisplayVersion);
    }

    #[test]
    fn log_levels() {
        let level = |l: &str| {
            Cli {
                loglevel: Some(l.into()),
                ..Cli::default()
            }
            .log_level()
        };
        assert_eq!(level("none"), LevelFilter::Off);
        assert_eq!(level("ERROR"), LevelFilter::Error);
        assert_eq!(level("trace"), LevelFilter::Trace);
        assert_eq!(level("bogus"), Cli::default().log_level());
    }
}
