FROM node:26.14.0-trixie-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS node

FROM rust:1.100.1-trixie@sha256:81a87d0b3d296888fc77f27fa8cd09a17b211a77f029254cbd6e67d148ec4539

RUN apt-get update \
	&& apt-get install -y --no-install-recommends \
		libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libxdo-dev libssl-dev \
		file xvfb xauth webkit2gtk-driver imagemagick \
	&& rm -rf /var/lib/apt/lists/*

COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules

RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
	&& ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx \
	&& rustup component add clippy rustfmt \
	&& cargo install tauri-driver --version 2.2.0 --locked \
	&& rm -rf /usr/local/cargo/registry /usr/local/cargo/git

RUN node --version && npm --version && cargo clippy --version && cargo fmt --version \
	&& tauri-driver --help >/dev/null && WebKitWebDriver --help >/dev/null

ENV CARGO_INCREMENTAL=1
