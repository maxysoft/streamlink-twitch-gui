use clap::Parser;
use log::LevelFilter;
use serde::Serialize;
use tauri::State;

const FLAGS: [&str; 16] = [
    "tray",
    "hide",
    "hidden",
    "min",
    "minimize",
    "minimized",
    "max",
    "maximize",
    "maximized",
    "reset-window",
    "loglevel",
    "theme",
    "launch",
    "goto",
    "help",
    "version",
];

/// A multi platform Twitch.tv browser for Streamlink
#[derive(Parser, Clone, Debug, Default, PartialEq, Serialize)]
#[command(version, ignore_errors = true)]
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
    let mut args = args.into_iter();
    Cli::try_parse_from(args.next().into_iter().chain(args.filter(|arg| known(arg))))
}

fn known(arg: &str) -> bool {
    match arg.strip_prefix("--") {
        Some(flag) => FLAGS.contains(&flag.split_once('=').map_or(flag, |(name, _)| name)),
        None => !arg.starts_with('-') || matches!(arg, "-l" | "-h" | "-V"),
    }
}

#[tauri::command]
pub fn get_cli_args(cli: State<'_, Cli>) -> Cli {
    cli.inner().clone()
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
