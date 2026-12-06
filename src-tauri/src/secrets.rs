use keyring::{Entry, Error};
use tauri::async_runtime::spawn_blocking;

const SERVICE: &str = "streamlink-twitch-gui";
const USER: &str = "twitch-access-token";
const MAX_TOKEN: usize = 256;

fn entry() -> Result<Entry, String> {
    Entry::new(SERVICE, USER).map_err(|e| {
        let cause = Entry::store_status().as_ref().err().unwrap_or(&e);
        format!("the system keyring is not available: {cause}")
    })
}

fn failed(e: Error) -> String {
    format!("system keyring error: {e}")
}

async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    spawn_blocking(f)
        .await
        .map_err(|e| format!("system keyring error: {e}"))?
}

#[tauri::command]
pub async fn token_keyring_get() -> Result<Option<String>, String> {
    blocking(|| match entry()?.get_password() {
        Ok(token) => Ok(Some(token)),
        Err(Error::NoEntry) => Ok(None),
        Err(e) => Err(failed(e)),
    })
    .await
}

#[tauri::command]
pub async fn token_keyring_set(token: String) -> Result<(), String> {
    if token.is_empty()
        || token.len() > MAX_TOKEN
        || !token.bytes().all(|b| b.is_ascii_alphanumeric())
    {
        return Err("invalid token".into());
    }
    blocking(move || entry()?.set_password(&token).map_err(failed)).await
}

#[tauri::command]
pub async fn token_keyring_delete() -> Result<(), String> {
    blocking(|| match entry()?.delete_credential() {
        Ok(()) | Err(Error::NoEntry) => Ok(()),
        Err(e) => Err(failed(e)),
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use tauri::async_runtime::block_on;

    #[test]
    fn invalid_tokens_are_refused_before_the_keyring_is_used() {
        for token in ["", "a b", "abc\n", &"a".repeat(MAX_TOKEN + 1)] {
            assert_eq!(
                block_on(token_keyring_set(token.into())),
                Err("invalid token".into())
            );
        }
    }

    #[test]
    fn a_missing_secret_service_is_an_error() {
        if cfg!(target_os = "linux") && std::env::var_os("DBUS_SESSION_BUS_ADDRESS").is_none() {
            let error = block_on(token_keyring_get()).unwrap_err();
            assert!(
                error.starts_with("the system keyring is not available: ")
                    && error.contains("zbus error"),
                "{error}"
            );
            assert!(block_on(token_keyring_delete()).is_err());
        }
    }
}
